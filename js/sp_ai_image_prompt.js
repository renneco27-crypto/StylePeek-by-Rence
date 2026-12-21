/**
 * StylePeek — Right-Click "Image -> AI Prompt" (Gemini API Key)
 * js/sp_ai_image_prompt.js
 */
(function () {
  if (window.__spAiImagePromptLoaded) return;
  window.__spAiImagePromptLoaded = true;

  window.StylePeek = window.StylePeek || {};
  const SP = window.StylePeek;

  function showPromptResultModal(title, promptText, isError = false) {
    document.getElementById("sp-ai-prompt-modal")?.remove();
    const wrap = document.createElement("div");
    wrap.id = "sp-ai-prompt-modal";
    wrap.setAttribute("data-sp-ui", "true");
    wrap.style.cssText = [
      "position:fixed",
      "right:18px",
      "bottom:18px",
      "width:min(420px, calc(100vw - 36px))",
      "z-index:2147483647",
      "background:#18181B",
      "color:#FAF9F6",
      "border:1px solid rgba(255,255,255,0.14)",
      "border-radius:12px",
      "padding:14px",
      "box-shadow:0 16px 40px rgba(0,0,0,0.45)",
      "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif"
    ].join(";");

    const header = document.createElement("div");
    header.style.cssText = "display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;";
    const h = document.createElement("strong");
    h.textContent = title;
    h.style.cssText = `font-size:13px;color:${isError ? "#FCA5A5" : "#7CE0D3"};`;
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.textContent = "×";
    closeBtn.style.cssText = "all:unset;cursor:pointer;font-size:18px;color:#A1A1AA;padding:0 4px;";
    closeBtn.onclick = () => wrap.remove();
    header.appendChild(h);
    header.appendChild(closeBtn);

    const ta = document.createElement("textarea");
    ta.value = promptText;
    ta.readOnly = true;
    ta.style.cssText = [
      "width:100%",
      "min-height:110px",
      "background:#0B0B0D",
      "color:#F4F4F5",
      "border:1px solid #27272A",
      "border-radius:8px",
      "padding:8px",
      "font-size:12px",
      "line-height:1.45",
      "resize:vertical",
      "box-sizing:border-box"
    ].join(";");

    const actions = document.createElement("div");
    actions.style.cssText = "display:flex;gap:8px;justify-content:flex-end;margin-top:8px;";
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.textContent = "Copy Prompt";
    copyBtn.style.cssText = "all:unset;cursor:pointer;background:#C84B44;color:#FFF;font-size:11.5px;font-weight:700;padding:6px 12px;border-radius:7px;";
    copyBtn.onclick = async () => {
      try {
        await navigator.clipboard.writeText(promptText);
        copyBtn.textContent = "Copied!";
        setTimeout(() => { copyBtn.textContent = "Copy Prompt"; }, 1800);
      } catch {}
    };
    actions.appendChild(copyBtn);

    wrap.appendChild(header);
    wrap.appendChild(ta);
    wrap.appendChild(actions);
    document.body.appendChild(wrap);
  }

  async function requestGeminiPromptForImage(imageUrl) {
    if (!imageUrl) return;
    showPromptResultModal("Generating AI Prompt...", "Analyzing image with Gemini Flash...");

    chrome.storage.local.get(["sp_gemini_api_key"], (res) => {
      const apiKey = (res?.sp_gemini_api_key || "").trim();
      if (!apiKey) {
        const entered = window.prompt("Enter your free Gemini API key (from aistudio.google.com/apikey) to generate image prompts:");
        if (!entered || !entered.trim()) {
          showPromptResultModal("Gemini API Key Required", "Set your Gemini API key in StylePeek popup -> Pro Tools to enable Image -> AI Prompt.", true);
          return;
        }
        chrome.storage.local.set({ sp_gemini_api_key: entered.trim() }, () => {
          sendToBackground(imageUrl, entered.trim());
        });
      } else {
        sendToBackground(imageUrl, apiKey);
      }
    });
  }

  function sendToBackground(imageUrl, apiKey) {
    chrome.runtime.sendMessage(
      { action: "geminiImageToPrompt", imageUrl, apiKey },
      async (resp) => {
        if (chrome.runtime.lastError || !resp || !resp.ok) {
          showPromptResultModal(
            "Image -> Prompt Error",
            resp?.error || chrome.runtime.lastError?.message || "Failed to contact Gemini API.",
            true
          );
          return;
        }
        try { await navigator.clipboard.writeText(resp.prompt); } catch {}
        showPromptResultModal("AI Image Prompt (Copied!)", resp.prompt);
      }
    );
  }

  if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && msg.action === "triggerImageToPrompt" && msg.imageUrl) {
        requestGeminiPromptForImage(msg.imageUrl);
      }
    });
  }

  SP.aiImagePrompt = { requestGeminiPromptForImage, showPromptResultModal };
})();
