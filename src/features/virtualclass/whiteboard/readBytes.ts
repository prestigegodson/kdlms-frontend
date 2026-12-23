/** Old browsers have no `Blob.arrayBuffer`. */
export function readBytes(blob: Blob): Promise<Uint8Array<ArrayBuffer>> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error ?? new Error("The file couldn't be read"));
    reader.readAsArrayBuffer(blob);
  });
}
