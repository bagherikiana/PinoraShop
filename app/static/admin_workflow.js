"use strict";

for (const button of document.querySelectorAll("button[data-workflow]")) {
  const feedback = button.parentElement.querySelector("[role=status]");
  button.addEventListener("click", async () => {
    button.disabled = true;
    feedback.textContent = "";
    try {
      const url = "/admin/workflows/" + encodeURIComponent(button.dataset.workflow) + "/start";
      const response = await fetch(url, { method: "POST", headers: { "X-Admin-Action": "workflow" } });
      if (response.status === 202) {
        feedback.textContent = "اجرا شروع شد.";
      } else {
        const result = await response.json();
        feedback.textContent = result.detail?.code === "NO_QUEUED_PRODUCT_COPY"
          ? "درخواست تولید متن در صف نیست."
          : "اجرا شروع نشد. کمی بعد دوباره امتحان کنید.";
      }
    } catch {
      feedback.textContent = "پاسخ شروع اجرا دریافت نشد.";
    } finally {
      button.disabled = false;
    }
  });
}
