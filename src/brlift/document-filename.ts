export function documentFilename(client: string | undefined | null, number: string, format: "pdf" | "docx") {
  const safe = (value: string, fallback: string) => value.normalize("NFC")
    .replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, "-")
    .replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^[.\-]+|[.\-]+$/g, "").slice(0, 90) || fallback;
  return `${safe(client || "", "CLIENTE")}-${safe(number, "OS")}.${format}`;
}
