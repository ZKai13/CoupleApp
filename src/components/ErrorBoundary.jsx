import { Component } from 'react'
import { Knot } from './Graphics'

// 安全网:app 里任何地方出错,React 本来会把整个画面拆掉(深色模式下就是一片黑)。
// 包在最外面接住错误,改成显示"出了点问题"和一个重新打开的按钮。
// 这只能用 class 写(React 规定的),所以长得和别的组件不一样
class ErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error) {
    console.error('app 出错了:', error)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="app-crash">
        <Knot width={96} />
        <p className="app-crash-title">出了点问题</p>
        <button className="app-crash-button" onClick={() => window.location.reload()}>
          重新打开
        </button>
      </div>
    )
  }
}

export default ErrorBoundary
