type Fields = Record<string, string | number | boolean | null | undefined>;

export function log(event: string, fields: Fields = {}) {
  console.info(JSON.stringify({ level: "info", event, at: new Date().toISOString(), ...fields }));
}

export function logError(event: string, fields: Fields = {}) {
  console.error(JSON.stringify({ level: "error", event, at: new Date().toISOString(), ...fields }));
}
