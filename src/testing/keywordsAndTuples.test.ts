import { transpileString } from "./utils";

describe("python keyword property names", () => {
  it("uses the functional TypedDict syntax for keyword keys", async () => {
    const result = await transpileString(
      "export type Kw = { class: string; from: number; None: boolean; def?: string };",
    );
    expect(result).toEqual(
      [
        "from typing_extensions import NotRequired, TypedDict",
        "",
        'Kw = TypedDict("Kw", {',
        '  "class": str,',
        '  "from": float,',
        '  "None": bool,',
        '  "def": NotRequired[str]',
        "})",
      ].join("\n"),
    );
  });

  it("uses the functional TypedDict syntax for nested keyword keys", async () => {
    const result = await transpileString(
      "export type A = { class: { from: string } };",
    );
    expect(result).toContain("Ts2Py_");
    expect(result).toContain('"from": str');
    expect(result).toContain('"class": Ts2Py_');
    expect(result).not.toContain("class A(TypedDict)");
  });

  it("keeps the class syntax for soft keywords", async () => {
    const result = await transpileString(
      "export type A = { match: string; type: string };",
    );
    expect(result).toContain("class A(TypedDict):\n  match: str\n  type: str");
  });
});

describe("tuple types with rest and optional elements", () => {
  it("emits rest elements with Unpack", async () => {
    const result = await transpileString(
      "export type RestTuple = [string, ...number[]];",
    );
    expect(result).toContain(
      "RestTuple = Tuple[str,Unpack[Tuple[float, ...]]]",
    );
    expect(result).toContain("Unpack");
  });

  it("emits optional elements as a union of tuple lengths", async () => {
    const result = await transpileString(
      "export type OptTuple = [string, number?];",
    );
    expect(result).toContain("OptTuple = Union[Tuple[str],Tuple[str,float]]");
  });

  it("includes the empty tuple when every element is optional", async () => {
    const result = await transpileString("export type A = [string?, number?];");
    expect(result).toContain(
      "A = Union[Tuple[()],Tuple[str],Tuple[str,float]]",
    );
  });

  it("keeps fixed tuples unchanged", async () => {
    const result = await transpileString("export type A = [string, number];");
    expect(result).toContain("A = Tuple[str,float]");
  });
});
