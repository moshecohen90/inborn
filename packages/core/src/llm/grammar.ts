interface Rule {
  type?: string;
  enum?: readonly string[];
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  maxItems?: number;
  items?: Rule;
  properties?: Record<string, Rule>;
}

/** The schema as a llama.cpp grammar that allows JSON on one line only: its own conversion lets the model write line breaks and indents, a third of the notes' tokens. */
export function compactGrammar(schema: Record<string, unknown>): string {
  const rules: string[] = [];
  const lit = (s: string) => JSON.stringify(s);
  const add = (name: string, body: string) => {
    rules.push(`${name} ::= ${body}`);
    return name;
  };
  const rule = (s: Rule, name: string): string => {
    if (s.enum) return add(name, s.enum.map((v) => lit(JSON.stringify(v))).join(" | "));
    if (s.type === "integer") {
      const from = s.minimum ?? 0;
      return add(name, Array.from({ length: (s.maximum ?? from) - from + 1 }, (_, i) => lit(String(from + i))).join(" | "));
    }
    if (s.type === "array" && s.items) {
      const item = rule(s.items, `${name}-item`);
      return add(name, `"[" (${item} (", " ${item}){0,${(s.maxItems ?? 100) - 1}})? "]"`);
    }
    if (s.properties) {
      const fields = Object.entries(s.properties).map(([k, v], i) => `${lit(`${i ? ", " : ""}${JSON.stringify(k)}: `)} ${rule(v, `${name}-${k.replace(/[^a-zA-Z0-9]+/g, "-")}`)}`);
      return add(name, `"{" ${fields.join(" ")} "}"`);
    }
    return add(name, `"\\"" char{${s.minLength ?? 0},${s.maxLength ?? 1000}} "\\""`);
  };
  rule(schema as Rule, "root");
  add("char", String.raw`[^"\\\x7F\x00-\x1F] | [\\] (["\\bfnrt] | "u" [0-9a-fA-F]{4})`);
  return rules.join("\n");
}
