// 把照片缩小到最长边 1024px、转成 JPEG,再变成 base64 文字(才能放进请求里送出去)。
// 为什么要缩小:手机原图常常 3~5 MB,上传慢又浪费额度;1024px 对认食物已经够清楚
export async function resizeImage(file, maxSide = 1024) {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('这张照片打不开,换一张试试'))
      el.src = url
    })

    // 等比例缩小;本来就比较小的不放大
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.naturalWidth * scale)
    canvas.height = Math.round(img.naturalHeight * scale)
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)

    // dataURL 长这样:"data:image/jpeg;base64,xxxx",后面那段才是照片
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85)
    return { base64: dataUrl.split(',')[1], mimeType: 'image/jpeg', preview: dataUrl }
  } finally {
    URL.revokeObjectURL(url)
  }
}
