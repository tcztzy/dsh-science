export const pngBase64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aB9sAAAAASUVORK5CYII=";

export function blockquote(text: string) {
  return text.split("\n").map(line => "> " + line).join("\n");
}
