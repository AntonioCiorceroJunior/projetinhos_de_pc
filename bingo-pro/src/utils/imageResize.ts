export async function resizeImageFileToDataUrl(file: File, maxW = 320, maxH = 160): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('File is not an image');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        const scale = Math.min(maxW / width, maxH / height);
        width *= scale;
        height *= scale;

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Failed to get 2D context'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);

        let dataUrl = canvas.toDataURL('image/png');
        if (dataUrl.length <= 140_000) {
          resolve(dataUrl);
          return;
        }

        dataUrl = canvas.toDataURL('image/webp', 0.85);
        if (dataUrl.length <= 140_000) {
          resolve(dataUrl);
          return;
        }

        dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        resolve(dataUrl);
      };
      img.onerror = reject;
      img.src = e.target?.result as string;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
