import "dotenv/config";

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value?.trim()) {
    throw new Error(`Set ${name} before starting the API.`);
  }
  return value;
}
