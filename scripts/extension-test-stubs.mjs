import { registerHooks } from "node:module";

const schema = (kind) => (options) => ({ kind, ...options });
export const Type = {
  Object: schema("Object"),
  Record: (keys,values,options)=>({kind:"Record",keys,values,...options}),
  Array: (items, options) => ({kind:"Array",items,...options}),
  String: schema("String"),
  Boolean: schema("Boolean"),
  Null: schema("Null"),
  Number: schema("Number"),
  Integer: schema("Integer"),
  Optional: (inner) => ({ kind: "Optional", inner }),
  Union: (members, options) => ({ kind: "Union", members, ...options }),
  Literal: (value) => ({ value }),
};

export function readStoredCredential() {
  return undefined;
}

export async function importTestExtension(specifier) {
  const hooks = registerHooks({
    resolve(name, context, nextResolve) {
      if (name === "typebox" || name === "@earendil-works/pi-coding-agent") {
        return { url: import.meta.url, shortCircuit: true };
      }
      return nextResolve(name, context);
    },
  });
  try {
    return await import(specifier);
  } finally {
    hooks.deregister();
  }
}
