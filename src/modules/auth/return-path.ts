/** Limita o retorno pós-login ao caminho de uma página no próprio site. */
const localOrigin = "https://vitrine.test";

function isLocalPath(path: string): boolean {
  return (
    path.startsWith("/") &&
    !path.startsWith("//") &&
    [...path].every((character) => {
      const code = character.charCodeAt(0);
      return character !== "\\" && code >= 32 && code !== 127;
    })
  );
}

export function safeReturnPath(value: unknown): string | null {
  if (typeof value !== "string" || !isLocalPath(value)) return null;
  try {
    if (!isLocalPath(decodeURIComponent(value))) return null;
    const parsed = new URL(value, localOrigin);
    return parsed.origin === localOrigin && isLocalPath(parsed.pathname) ? value : null;
  } catch {
    return null;
  }
}

export function loginPath(returnPath: string | null): string {
  return returnPath ? `/entrar?next=${encodeURIComponent(returnPath)}` : "/entrar";
}
