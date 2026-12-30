import { Component, type ContextType, type ReactNode } from "react";
import { I18nContext } from "./i18n";
import { reportUiError } from "./uiErrors";

interface Props {
  children: ReactNode;
  name: string;
  silent?: boolean;
  onClose?: () => void;
}

export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  static contextType = I18nContext;
  declare context: ContextType<typeof I18nContext>;
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    if (!this.props.silent) reportUiError(`${this.props.name} could not be displayed. Unsaved edits may not have been saved.`);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    if (this.props.silent) return null;
    const { t, message } = this.context;
    const { name } = this.props;
    return (
      <div className={`component-error ${name === "Firstlight" ? "root-error-toast" : ""}`} role="alert">
        <p>{message(`${name} could not be displayed. Reload to try again; unsaved edits may be lost.`)}</p>
        <button type="button" onClick={() => window.location.reload()}>
          {t("RELOAD", "重新加载")}
        </button>
        {this.props.onClose && (
          <button type="button" onClick={this.props.onClose}>
            {t("CLOSE", "关闭")}
          </button>
        )}
      </div>
    );
  }
}
