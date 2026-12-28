// The signed upload URL takes the bytes as they are: no token, only the headers it was signed with.
// XMLHttpRequest because fetch reports no upload progress.
import { ApiError } from "./api";

export function putFile(url: string, headers: Record<string, string>, blob: Blob, progress: (percent: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);
    request.timeout = 120_000;
    request.upload.onprogress = (e) => e.lengthComputable && progress(Math.round((e.loaded / e.total) * 100));
    request.onload = () => {
      if (request.status < 300) return resolve();
      let code = "";
      try {
        code = JSON.parse(request.responseText).code ?? "";
      } catch {
        // Not a problem document (a storage service, a gateway).
      }
      reject(new ApiError(request.status, code));
    };
    request.onerror = request.ontimeout = () => reject(new ApiError(0, "NETWORK"));
    request.send(blob);
  });
}
