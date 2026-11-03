// 首页按"拍一餐"选好的照片,交给饮食页继续处理(像接力棒:首页放下,饮食页一打开就拿走)。
// 放在一个普通变量里就好:只在同一次打开 app 里、换页的那一下用到
let pending = null

export function handoffPhoto(file) {
  pending = file
}

// 拿走(拿一次就清空,重新整理或之后再进饮食页不会又跳出来)
export function takePhoto() {
  const file = pending
  pending = null
  return file
}
