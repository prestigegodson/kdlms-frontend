import type { FileUrl } from "@/api/whiteboards";

/** Opens a saved board's PDF in a new tab. */
export async function openPdfTab(getUrl: () => Promise<FileUrl>): Promise<void> {
  // Opened at once and pointed at the PDF later: Safari blocks a tab that opens after a request.
  const tab = window.open("", "_blank");
  if (tab) tab.opener = null;
  try {
    const { url } = await getUrl();
    if (tab) tab.location.href = url;
    else window.location.assign(url);
  } catch (error) {
    tab?.close();
    throw error;
  }
}
