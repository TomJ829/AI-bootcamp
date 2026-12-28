import { Component } from 'react'

// 모델 로드에 실패해도 페이지의 글자는 그대로 보이도록 오류를 3D 화면 안에서 처리
export default class ModelErrorBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch() {
    this.props.onError()
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
}
