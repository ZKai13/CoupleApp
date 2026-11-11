// 把用户选的照片裁成正方形、缩小,再压成 JPEG。
// 手机拍的照片动不动好几 MB,头像只需要几十 KB,缩小后上传快、也省 Supabase 的空间。
export function resizeToSquare(file, size) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)

    img.onload = () => {
      // 取正中间的正方形
      const side = Math.min(img.width, img.height)
      const canvas = document.createElement('canvas')
      canvas.width = size
      canvas.height = size
      canvas
        .getContext('2d')
        .drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size)
      URL.revokeObjectURL(url)
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('图片处理失败'))),
        'image/jpeg',
        0.85,
      )
    }

    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('读不了这张图片,换一张试试'))
    }

    img.src = url
  })
}

// 照片:不裁剪,只把长的那一边缩到 maxSide 以内,再压成 JPEG。
// (头像要正方形所以裁;美食、风景照要保留完整的画面,所以只缩小。)
export function resizeToFit(file, maxSide) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)

    img.onload = () => {
      // 已经比 maxSide 小的图不放大
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(img.width * scale)
      canvas.height = Math.round(img.height * scale)
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
      URL.revokeObjectURL(url)
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('图片处理失败'))),
        'image/jpeg',
        0.85,
      )
    }

    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('读不了这张图片,换一张试试'))
    }

    img.src = url
  })
}

// 照片(Blob)→ base64 文字,才能放进请求里送去云端小程序
export function toBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = () => reject(new Error('照片读不了'))
    reader.readAsDataURL(blob)
  })
}
