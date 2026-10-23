import './Avatar.css'

// 圆形头像:有图片就显示图片,没有就显示名字的第一个字
function Avatar({ url, name, size = 40 }) {
  const initial = (name || '?').trim().charAt(0).toUpperCase()

  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.42 }}>
      {url ? <img src={url} alt="" /> : initial}
    </span>
  )
}

export default Avatar
