const built = new Map<string, RegExp>();

/** Building these long patterns costs a phone far more than running them, and every line of a talk is read again after each slice. With the g flag, set lastIndex before use. */
export function compiled(source: string, flags: string): RegExp {
  const key = `${flags}/${source}`;
  let re = built.get(key);
  if (!re) built.set(key, (re = new RegExp(source, flags)));
  return re;
}
