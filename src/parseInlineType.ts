import ts, { TypeFlags } from "typescript";
import { ParserState } from "./ParserState";
import {
  newHashedHelperTypeName,
  newIndexedHelperTypeName,
} from "./newHelperTypeName";
import { parseTypeDefinition } from "./parseTypeDefinition";
import { getCanonicalTypeName } from "./canonicalTypeName";

export const parseInlineType = (state: ParserState, type: ts.Type) => {
  const result = tryToParseInlineType(state, type);
  if (result !== undefined) {
    return result;
  } else {
    throw new Error(`could not parse type`);
  }
};

export const tryToParseInlineType = (
  state: ParserState,
  type: ts.Type,
  globalScope?: boolean,
): string | undefined => {
  const known = state.knownTypes.get(type);

  if (known !== undefined) {
    return known;
  } else if (type === state.typechecker.getTrueType()) {
    state.imports.add("Literal");
    return "Literal[True]";
  } else if (type === state.typechecker.getFalseType()) {
    state.imports.add("Literal");
    return "Literal[False]";
  } else if (
    type === state.typechecker.getAnyType() ||
    (type.flags & TypeFlags.Unknown) !== 0
  ) {
    state.imports.add("Any");
    return "Any";
  } else if (
    type.getFlags() &
    (ts.TypeFlags.TypeParameter | ts.TypeFlags.TypeVariable)
  ) {
    // we don't support types with generic type parameters
    return `object`;
  } else if (type.isLiteral()) {
    state.imports.add("Literal");
    return `Literal[${JSON.stringify(type.value)}]`;
  } else if (type.isUnion()) {
    state.imports.add("Union");
    return `Union[${type.types
      .map((v) => parseInlineType(state, v))
      .join(",")}]`;
  } else if (state.typechecker.isTupleType(type)) {
    return parseTupleType(state, type as ts.TupleTypeReference);
  } else if (type.getStringIndexType() !== undefined) {
    state.imports.add("Dict");
    return `Dict[str,${parseInlineType(state, type.getStringIndexType()!)}]`;
  } else if (state.typechecker.isArrayLikeType(type)) {
    const typeArguments = state.typechecker.getTypeArguments(
      type as ts.TypeReference,
    );
    if (typeArguments.length === 1) {
      state.imports.add("List");
      return `List[${parseInlineType(state, typeArguments[0]!)}]`;
    } else {
      // TODO: figure out why we reach this and replace with correct type definition
      return `object`;
    }
  } else if (type.flags & TypeFlags.TemplateLiteral) {
    // there is no way to represent template literals in Python,
    // so we fallback to string
    return "str";
  } else if (type.flags & TypeFlags.ESSymbolLike) {
    const knownType = state.knownTypes.get(type);
    if (state.knownTypes.has(type)) {
      return knownType;
    } else {
      // we must create a new type to represent the symbol
      state.imports.add("NewType");
      const name = newIndexedHelperTypeName(state, type, "symbol");
      state.statements.push(
        `${name} = NewType(${JSON.stringify(name)}, object)`,
      );
      state.knownTypes.set(type, name);
      return name;
    }
  } else {
    // assume interface or object, we need to create a helper type
    if (!globalScope) {
      const canonicalName = getCanonicalTypeName(state, type);
      const semanticallyIdenticalType = state.knownTypes.get(canonicalName);
      if (semanticallyIdenticalType !== undefined) {
        // we can re-use an existing helper type
        return semanticallyIdenticalType;
      } else {
        // we must create a new type
        const helperName = newHashedHelperTypeName(state, type);
        parseTypeDefinition(state, helperName, type);
        state.knownTypes.set(canonicalName, helperName);
        return helperName;
      }
    } else {
      // type cannot be defined inline
      return undefined;
    }
  }
};

const tupleLiteral = (elements: string[]) =>
  elements.length === 0 ? "Tuple[()]" : `Tuple[${elements.join(",")}]`;

const parseTupleType = (state: ParserState, type: ts.TupleTypeReference) => {
  state.imports.add("Tuple");
  const checker = state.typechecker;
  const flags = type.target.elementFlags;
  const args = checker.getTypeArguments(type);

  const rendered = args.map((arg, i) => {
    const flag = flags[i] ?? ts.ElementFlags.Required;
    if (flag & ts.ElementFlags.Rest) {
      // "...T[]": the type argument is the element type T.
      state.imports.add("Unpack");
      return `Unpack[Tuple[${parseInlineType(state, arg)}, ...]]`;
    }
    if (flag & ts.ElementFlags.Variadic) {
      // "...T" where T is a tuple type parameter.
      state.imports.add("Unpack");
      return `Unpack[${parseInlineType(state, arg)}]`;
    }
    if (flag & ts.ElementFlags.Optional) {
      // Optional elements carry "| undefined"; the union of lengths expresses that.
      return parseInlineType(state, checker.getNonNullableType(arg));
    }
    return parseInlineType(state, arg);
  });

  const optionalIndexes = flags
    .map((flag, i) => (flag & ts.ElementFlags.Optional ? i : -1))
    .filter((i) => i >= 0);

  if (optionalIndexes.length === 0) {
    return tupleLiteral(rendered);
  }

  // "[A, B?, C?]" becomes "Union[Tuple[A], Tuple[A,B], Tuple[A,B,C]]".
  const firstOptional = optionalIndexes[0]!;
  const lastOptional = optionalIndexes[optionalIndexes.length - 1]!;
  const variants: string[] = [];
  for (let end = firstOptional; end <= lastOptional + 1; end++) {
    variants.push(tupleLiteral(rendered.slice(0, end)));
  }
  // Elements after the optional ones require every optional element to be present.
  if (lastOptional + 1 < rendered.length) {
    variants.push(tupleLiteral(rendered));
  }
  if (variants.length === 1) {
    return variants[0]!;
  }
  state.imports.add("Union");
  return `Union[${variants.join(",")}]`;
};
