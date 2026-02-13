import localizeErrorMessageJa, {
  maskProviderNamesInText,
} from "@/utils/localizeErrorMessageJa";

let activeDialogClose = null;

function localizeDialogText(value, options = {}) {
  return localizeErrorMessageJa(value, options);
}

function closeExistingDialog() {
  if (typeof activeDialogClose === "function") {
    activeDialogClose();
    activeDialogClose = null;
  }
}

function createButton({ label, kind = "secondary", onClick }) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.style.height = "36px";
  button.style.padding = "0 14px";
  button.style.borderRadius = "10px";
  button.style.border = "1px solid";
  button.style.fontSize = "14px";
  button.style.fontWeight = "600";
  button.style.cursor = "pointer";
  button.style.transition = "background-color 120ms ease";

  if (kind === "danger") {
    button.style.background = "#D92D20";
    button.style.color = "#FFFFFF";
    button.style.borderColor = "#D92D20";
    button.addEventListener("mouseenter", () => {
      button.style.background = "#B42318";
      button.style.borderColor = "#B42318";
    });
    button.addEventListener("mouseleave", () => {
      button.style.background = "#D92D20";
      button.style.borderColor = "#D92D20";
    });
  } else if (kind === "primary") {
    button.style.background = "#007AFF";
    button.style.color = "#FFFFFF";
    button.style.borderColor = "#007AFF";
    button.addEventListener("mouseenter", () => {
      button.style.background = "#006BE6";
      button.style.borderColor = "#006BE6";
    });
    button.addEventListener("mouseleave", () => {
      button.style.background = "#007AFF";
      button.style.borderColor = "#007AFF";
    });
  } else {
    button.style.background = "#FFFFFF";
    button.style.color = "#3C3C43";
    button.style.borderColor = "#D2D2D7";
    button.addEventListener("mouseenter", () => {
      button.style.background = "#F5F5F7";
    });
    button.addEventListener("mouseleave", () => {
      button.style.background = "#FFFFFF";
    });
  }

  button.addEventListener("click", onClick);
  return button;
}

function createDialogScaffold({ title = "確認", message = "", role = "dialog" }) {
  const safeTitle = localizeDialogText(title);
  const safeMessage = localizeDialogText(message, { fallbackGeneric: true });

  const overlay = document.createElement("div");
  overlay.setAttribute("role", role);
  overlay.setAttribute("aria-modal", "true");
  overlay.style.position = "fixed";
  overlay.style.inset = "0";
  overlay.style.zIndex = "100010";
  overlay.style.background = "rgba(0,0,0,0.35)";
  overlay.style.backdropFilter = "blur(1px)";
  overlay.style.display = "flex";
  overlay.style.alignItems = "center";
  overlay.style.justifyContent = "center";
  overlay.style.padding = "16px";

  const panel = document.createElement("div");
  panel.style.width = "100%";
  panel.style.maxWidth = "520px";
  panel.style.background = "#FFFFFF";
  panel.style.border = "1px solid #D2D2D7";
  panel.style.borderRadius = "16px";
  panel.style.boxShadow = "0 16px 40px rgba(0,0,0,0.16)";
  panel.style.overflow = "hidden";

  const header = document.createElement("div");
  header.style.padding = "16px 20px";
  header.style.borderBottom = "1px solid #E5E7EB";
  header.style.fontSize = "15px";
  header.style.fontWeight = "600";
  header.style.color = "#1D1D1F";
  header.textContent = safeTitle;

  const body = document.createElement("div");
  body.style.padding = "16px 20px";
  body.style.fontSize = "14px";
  body.style.lineHeight = "1.6";
  body.style.color = "#3C3C43";
  body.style.whiteSpace = "pre-wrap";
  body.textContent = safeMessage;

  const footer = document.createElement("div");
  footer.style.padding = "12px 20px 16px";
  footer.style.borderTop = "1px solid #E5E7EB";
  footer.style.display = "flex";
  footer.style.justifyContent = "flex-end";
  footer.style.gap = "8px";
  footer.style.background = "#FCFCFD";

  panel.appendChild(header);
  panel.appendChild(body);
  panel.appendChild(footer);
  overlay.appendChild(panel);

  return { overlay, panel, body, footer };
}

export function showConfirmDialog({
  title = "確認",
  message = "",
  confirmLabel = "OK",
  cancelLabel = "キャンセル",
  danger = false,
} = {}) {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.resolve(false);
  }

  return new Promise((resolve) => {
    closeExistingDialog();
    const { overlay, body, footer } = createDialogScaffold({ title, message });

    const close = (result = false) => {
      document.removeEventListener("keydown", onKeyDown);
      overlay.remove();
      if (activeDialogClose) activeDialogClose = null;
      resolve(result);
    };

    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close(false);
      }
    };

    const cancelButton = createButton({
      label: cancelLabel,
      kind: "secondary",
      onClick: () => close(false),
    });

    const confirmButton = createButton({
      label: confirmLabel,
      kind: danger ? "danger" : "primary",
      onClick: () => close(true),
    });

    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) close(false);
    });

    footer.appendChild(cancelButton);
    footer.appendChild(confirmButton);
    activeDialogClose = () => close(false);
    document.addEventListener("keydown", onKeyDown);
    document.body.appendChild(overlay);
    confirmButton.focus();
    if (!message) {
      body.style.display = "none";
      footer.style.borderTop = "none";
    }
  });
}

export function showAlertDialog({
  title = "お知らせ",
  message = "",
  acknowledgeLabel = "閉じる",
} = {}) {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    closeExistingDialog();
    const { overlay, body, footer } = createDialogScaffold({
      title,
      message,
      role: "alertdialog",
    });

    const close = () => {
      document.removeEventListener("keydown", onKeyDown);
      overlay.remove();
      if (activeDialogClose) activeDialogClose = null;
      resolve();
    };

    const onKeyDown = (event) => {
      if (event.key === "Escape" || event.key === "Enter") {
        event.preventDefault();
        close();
      }
    };

    const acknowledgeButton = createButton({
      label: acknowledgeLabel,
      kind: "primary",
      onClick: close,
    });

    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) close();
    });

    footer.appendChild(acknowledgeButton);
    activeDialogClose = close;
    document.addEventListener("keydown", onKeyDown);
    document.body.appendChild(overlay);
    acknowledgeButton.focus();
    if (!message) {
      body.style.display = "none";
      footer.style.borderTop = "none";
    }
  });
}

export function showPromptDialog({
  title = "入力",
  message = "",
  placeholder = "",
  defaultValue = "",
  confirmLabel = "OK",
  cancelLabel = "キャンセル",
} = {}) {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    closeExistingDialog();
    const { overlay, body, footer } = createDialogScaffold({ title, message });

    const inputWrap = document.createElement("div");
    inputWrap.style.marginTop = message ? "12px" : "0";

    const input = document.createElement("input");
    input.type = "text";
    input.value = maskProviderNamesInText(defaultValue || "");
    input.placeholder = maskProviderNamesInText(placeholder || "");
    input.style.width = "100%";
    input.style.height = "40px";
    input.style.padding = "0 12px";
    input.style.border = "1px solid #D2D2D7";
    input.style.borderRadius = "10px";
    input.style.fontSize = "14px";
    input.style.color = "#1D1D1F";
    input.style.outline = "none";
    input.autocomplete = "off";
    inputWrap.appendChild(input);
    body.appendChild(inputWrap);

    const close = (result = null) => {
      document.removeEventListener("keydown", onKeyDown);
      overlay.remove();
      if (activeDialogClose) activeDialogClose = null;
      resolve(result);
    };

    const submit = () => close(input.value);

    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close(null);
      } else if (event.key === "Enter") {
        event.preventDefault();
        submit();
      }
    };

    const cancelButton = createButton({
      label: cancelLabel,
      kind: "secondary",
      onClick: () => close(null),
    });

    const confirmButton = createButton({
      label: confirmLabel,
      kind: "primary",
      onClick: submit,
    });

    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) close(null);
    });

    footer.appendChild(cancelButton);
    footer.appendChild(confirmButton);
    activeDialogClose = () => close(null);
    document.addEventListener("keydown", onKeyDown);
    document.body.appendChild(overlay);

    input.focus();
    input.select();
  });
}
