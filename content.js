/**
 * StylePeek Studio — Main Controller & Studio Dock
 * content.js
 */

(function () {
  if (!document.documentElement || (document.contentType && !/html/i.test(document.contentType))) return;
  if (window.__stylePeekInjected) return;
  window.__stylePeekInjected = true;

  window.StylePeek = window.StylePeek || {};
  const SP = window.StylePeek;
  const state = SP.state;

  /* ── Scaffold Studio Root, Dock, Drawer, Floating Preview & Modal ── */
  const root = document.createElement("div");
  root.id = "sp-root";
  root.innerHTML = `
    <!-- Outlines with 4 Corner Resizers -->
    <div id="sp-hover-box"></div>
    <div id="sp-hover-label"></div>
    <div id="sp-select-box">
      <div id="sp-select-badge"></div>
      <div class="sp-resize-handle nw" data-dir="nw" title="Drag corner to stretch"></div>
      <div class="sp-resize-handle ne" data-dir="ne" title="Drag corner to stretch"></div>
      <div class="sp-resize-handle se" data-dir="se" title="Drag corner to stretch"></div>
      <div class="sp-resize-handle sw" data-dir="sw" title="Drag corner to stretch"></div>
    </div>

    <!-- Magnetic Snap Guidelines -->
    <div id="sp-snap-guide-h"></div>
    <div id="sp-snap-guide-v"></div>

    <!-- Right-Click Quick Dropdown Menu -->
    <div id="sp-context-menu">
      <div class="sp-ctx-header">
        <div class="sp-ctx-title-row">
          <span class="sp-ctx-tag" id="sp-ctx-tag">div</span>
          <span class="sp-ctx-name" id="sp-ctx-name">.element</span>
        </div>
        <span class="sp-ctx-coords" id="sp-ctx-coords">0×0 · X: 0 Y: 0</span>
      </div>

      <div class="sp-ctx-section">
        <button type="button" class="sp-ctx-item" data-action="edit-text">
          <span class="sp-ctx-item-left"><span class="sp-ctx-icon">${SP_ICONS.type}</span><span class="sp-ctx-label">Edit Text</span></span>
          <span class="sp-ctx-kbd">DblClick</span>
        </button>
        <button type="button" class="sp-ctx-item" data-action="transform-code">
          <span class="sp-ctx-item-left"><span class="sp-ctx-icon">${SP_ICONS.code}</span><span class="sp-ctx-label">Transform Code</span></span>
          <span class="sp-ctx-kbd">Code</span>
        </button>
        <button type="button" class="sp-ctx-item" data-action="open-style">
          <span class="sp-ctx-item-left"><span class="sp-ctx-icon">${SP_ICONS.palette}</span><span class="sp-ctx-label">Colors & Border</span></span>
          <span class="sp-ctx-kbd">C</span>
        </button>
        <button type="button" class="sp-ctx-item" data-action="open-palette">
          <span class="sp-ctx-item-left"><span class="sp-ctx-icon">${SP_ICONS.dropper}</span><span class="sp-ctx-label">Website Palette</span></span>
          <span class="sp-ctx-kbd">P</span>
        </button>
        <button type="button" class="sp-ctx-item" data-action="step-behind">
          <span class="sp-ctx-item-left"><span class="sp-ctx-icon">${SP_ICONS.stepDown}</span><span class="sp-ctx-label">Step Behind</span></span>
          <span class="sp-ctx-kbd">Step</span>
        </button>
        <button type="button" class="sp-ctx-item" data-action="move-to-back">
          <span class="sp-ctx-item-left"><span class="sp-ctx-icon">${SP_ICONS.layers}</span><span class="sp-ctx-label">Move to Back</span></span>
          <span class="sp-ctx-kbd">[</span>
        </button>
        <button type="button" class="sp-ctx-item" data-action="bring-to-front">
          <span class="sp-ctx-item-left"><span class="sp-ctx-icon">${SP_ICONS.stepUp}</span><span class="sp-ctx-label">Bring to Front</span></span>
          <span class="sp-ctx-kbd">]</span>
        </button>
      </div>

      <div class="sp-ctx-divider"></div>

      <div class="sp-ctx-section">
        <button type="button" class="sp-ctx-item" data-action="duplicate">
          <span class="sp-ctx-item-left"><span class="sp-ctx-icon">${SP_ICONS.box}</span><span class="sp-ctx-label">Duplicate Layer</span></span>
          <span class="sp-ctx-kbd">Ctrl+V</span>
        </button>
        <button type="button" class="sp-ctx-item" data-action="move">
          <span class="sp-ctx-item-left"><span class="sp-ctx-icon">${SP_ICONS.move}</span><span class="sp-ctx-label">Move Position</span></span>
          <span class="sp-ctx-kbd">M</span>
        </button>
        <button type="button" class="sp-ctx-item" data-action="resize">
          <span class="sp-ctx-item-left"><span class="sp-ctx-icon">${SP_ICONS.resize}</span><span class="sp-ctx-label">Stretch / Resize</span></span>
          <span class="sp-ctx-kbd">S</span>
        </button>
      </div>

      <div class="sp-ctx-divider"></div>

      <div class="sp-ctx-section">
        <button type="button" class="sp-ctx-item danger" data-action="delete">
          <span class="sp-ctx-item-left"><span class="sp-ctx-icon">${SP_ICONS.trash}</span><span class="sp-ctx-label">Delete Element</span></span>
          <span class="sp-ctx-kbd">Del</span>
        </button>
        <button type="button" class="sp-ctx-item" data-action="undo">
          <span class="sp-ctx-item-left"><span class="sp-ctx-icon">${SP_ICONS.undo}</span><span class="sp-ctx-label">Undo Last Action</span></span>
          <span class="sp-ctx-kbd">Ctrl+Z</span>
        </button>
      </div>
    </div>

    <!-- Dedicated Sleek Code Transform Modal -->
    <div id="sp-code-modal" class="sp-code-modal-overlay">
      <div class="sp-code-modal-card">
        <div class="sp-code-modal-header">
          <div class="sp-code-modal-title-row">
            <span class="sp-code-modal-badge" id="sp-code-modal-badge">&lt;div&gt;</span>
            <span class="sp-code-modal-title" id="sp-code-modal-title">Transform Element Code</span>
          </div>
          <button type="button" class="sp-code-modal-close" id="sp-code-modal-close" title="Close (Esc)">✕</button>
        </div>

        <div class="sp-code-modal-img-row" id="sp-code-modal-img-row" style="display:flex;">
          <label class="sp-code-modal-label">Image Source URL (or Drag &amp; Drop Image File Here):</label>
          <div class="sp-code-modal-img-inputs">
            <input type="text" class="sp-code-modal-input" id="sp-code-modal-img-url" placeholder="https://..., data:image/..., or drop an image file here" />
            <button type="button" class="sp-code-modal-btn-sub" id="sp-code-modal-img-apply">Update Image</button>
          </div>
        </div>

        <div class="sp-code-modal-img-row" id="sp-code-modal-font-row" style="display:flex;padding-top:0;">
          <label class="sp-code-modal-label">Font Family (Google / System Font):</label>
          <div class="sp-code-modal-img-inputs">
            <select class="sp-code-modal-input" id="sp-code-modal-font-select" style="max-width:190px;cursor:pointer;">
              <option value="">Pick Font...</option>
              <option value="Inter">Inter</option>
              <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
              <option value="Space Grotesk">Space Grotesk</option>
              <option value="Poppins">Poppins</option>
              <option value="Montserrat">Montserrat</option>
              <option value="DM Sans">DM Sans</option>
              <option value="Playfair Display">Playfair Display</option>
              <option value="Merriweather">Merriweather</option>
              <option value="Syne">Syne</option>
              <option value="Bebas Neue">Bebas Neue</option>
              <option value="JetBrains Mono">JetBrains Mono</option>
            </select>
            <input type="text" class="sp-code-modal-input" id="sp-code-modal-font-input" placeholder="Custom font name..." />
            <button type="button" class="sp-code-modal-btn-sub" id="sp-code-modal-font-apply">Apply Font</button>
          </div>
        </div>

        <div class="sp-code-modal-editor-wrap">
          <div class="sp-code-modal-editor-bar">
            <span class="sp-code-modal-editor-lang">HTML · Live Code</span>
            <span class="sp-code-modal-editor-hint">Edit tag, attributes, classes or inner content</span>
          </div>
          <textarea class="sp-code-modal-textarea" id="sp-code-modal-textarea" spellcheck="false" placeholder="<element>...</element>"></textarea>
        </div>

        <div class="sp-code-modal-footer">
          <div class="sp-code-modal-shortcut-hint">
            <kbd>Ctrl</kbd> + <kbd>Enter</kbd> to Apply live &middot; <kbd>Esc</kbd> to Cancel
          </div>
          <div class="sp-code-modal-actions">
            <button type="button" class="sp-code-modal-btn-cancel" id="sp-code-modal-cancel">Cancel</button>
            <button type="button" class="sp-code-modal-btn-apply" id="sp-code-modal-apply">Apply Code Changes &rarr;</button>
          </div>
        </div>
      </div>
    </div>

    <!-- Floating Tactile Sidebar Dock (CTRL+SPC UI Kit) -->
    <div id="sp-sidebar-dock">
      <div id="sp-dock-handle" title="Drag dock">${SP_ICONS.grip}</div>
      <button class="sp-dock-btn sp-dock-active" data-tool="inspect" title="Inspect & Select Element (I)">${SP_ICONS.inspect}</button>
      <button class="sp-dock-btn" data-tool="move" title="Move & Drag Any Layer (M)">${SP_ICONS.move}</button>
      <button class="sp-dock-btn" data-tool="resize" title="Stretch / Resize Element (S)">${SP_ICONS.resize}</button>
      <button class="sp-dock-btn add-btn" data-tool="add" id="sp-dock-add" title="Add Element or Picture (A)">${SP_ICONS.plus}</button>
      <button class="sp-dock-btn" data-tool="draw" id="sp-dock-draw" title="Freehand Draw &amp; Spatial AI Shape Pinpoint (F)">${SP_ICONS.draw}</button>
      <button class="sp-dock-btn" data-tool="delete" title="Delete Element (D)">${SP_ICONS.trash}</button>
      <button class="sp-dock-btn undo-btn" id="sp-dock-undo" title="Undo Last Action (Ctrl+Z)">${SP_ICONS.undo}</button>
      <div class="sp-dock-sep"></div>
      <button class="sp-dock-btn" id="sp-dock-view-mode" title="Toggle Console Taskbar / Floating Dock">${SP_ICONS.mobile}</button>
      <button class="sp-dock-btn" id="sp-dock-capture" title="Copy AI Page Position Pinpoint to Clipboard">${SP_ICONS.camera}</button>
      <button class="sp-dock-btn power-btn" id="sp-dock-power" title="Close Studio">${SP_ICONS.power}</button>
    </div>

    <!-- Style & Colors Drawer -->
    <div id="sp-drawer">
      <div id="sp-drawer-header">
        <div id="sp-drawer-drag-handle" title="Drag to move panel anywhere on screen">${SP_ICONS.grip}</div>
        <div class="sp-drawer-title-group">
          <span id="sp-drawer-tag">div</span>
          <span id="sp-drawer-name">.element</span>
          <button class="sp-lock-tag" id="sp-btn-edit-text" title="Click to edit words directly on the page">Edit Text</button>
          <button class="sp-lock-tag" id="sp-lock-btn" title="Target Lock protects from accidental clicks. Click to toggle.">Locked</button>
          <button class="sp-lock-tag" id="sp-btn-undo" title="Undo last change (Ctrl+Z)">Undo</button>
          <button class="sp-lock-tag" id="sp-btn-deselect" title="Deselect element">Reset</button>
        </div>
        <button class="sp-drawer-close-btn" id="sp-drawer-close" title="Close drawer (Esc)">${SP_ICONS.close}</button>
      </div>

      <div id="sp-drawer-body">
        <div class="sp-tab-pane sp-active" id="pane-style">
          <div class="sp-color-grid">
            <div class="sp-color-card" id="sp-card-text">
              <span class="sp-color-label">Text Color</span>
              <div class="sp-color-input-row">
                <input type="text" class="sp-hex-input" id="sp-text-hex" value="#1C1C1E">
                <input type="color" class="sp-color-btn" id="sp-text-color" value="#1C1C1E">
              </div>
              <div class="sp-swatches-row" data-target="text">
                <div class="sp-color-swatch" style="background:#1C1C1E" data-col="#1C1C1E" title="Charcoal Ink"></div>
                <div class="sp-color-swatch" style="background:#78716C" data-col="#78716C" title="Warm Stone"></div>
                <div class="sp-color-swatch" style="background:#FAF9F6" data-col="#FAF9F6" title="Alabaster"></div>
                <div class="sp-color-swatch" style="background:#C84B44" data-col="#C84B44" title="Coral Accent"></div>
                <div class="sp-color-swatch" style="background:#7CE0D3" data-col="#7CE0D3" title="Mint"></div>
                <div class="sp-color-swatch" style="background:#FFFFFF" data-col="#FFFFFF" title="Pure White"></div>
              </div>
            </div>

            <div class="sp-color-card" id="sp-card-bg">
              <span class="sp-color-label">Layer / Box Fill</span>
              <div class="sp-color-input-row">
                <input type="text" class="sp-hex-input" id="sp-bg-hex" value="#F4F3EE">
                <input type="color" class="sp-color-btn" id="sp-bg-color" value="#F4F3EE">
              </div>
              <div class="sp-swatches-row" data-target="bg">
                <div class="sp-color-swatch" style="background:#F4F3EE" data-col="#F4F3EE" title="Warm Cream"></div>
                <div class="sp-color-swatch" style="background:#EAE8E0" data-col="#EAE8E0" title="Warm Stone"></div>
                <div class="sp-color-swatch" style="background:#FAF9F6" data-col="#FAF9F6" title="Alabaster"></div>
                <div class="sp-color-swatch" style="background:#1C1C1E" data-col="#1C1C1E" title="Charcoal"></div>
                <div class="sp-color-swatch" style="background:#C84B44" data-col="#C84B44" title="Coral Accent"></div>
                <div class="sp-color-swatch" style="background:transparent;border:1px dashed #78716C" data-col="transparent" title="Transparent"></div>
              </div>
            </div>

            <div class="sp-color-card" id="sp-card-border">
              <span class="sp-color-label">Border Color & Width</span>
              <div class="sp-color-input-row">
                <input type="text" class="sp-hex-input" id="sp-border-hex" value="#DCD9CE">
                <input type="color" class="sp-color-btn" id="sp-border-color" value="#DCD9CE">
              </div>
              <div class="sp-border-options-row">
                <select class="sp-border-select" id="sp-border-width" title="Border Width">
                  <option value="1px" selected>1px</option>
                  <option value="2px">2px</option>
                  <option value="3px">3px</option>
                  <option value="4px">4px</option>
                  <option value="0px">None (0px)</option>
                </select>
                <select class="sp-border-select" id="sp-border-style" title="Border Style">
                  <option value="solid" selected>Solid</option>
                  <option value="dashed">Dashed</option>
                  <option value="dotted">Dotted</option>
                </select>
              </div>
              <div class="sp-swatches-row" data-target="border">
                <div class="sp-color-swatch" style="background:#DCD9CE" data-col="#DCD9CE" title="Sandstone Rule"></div>
                <div class="sp-color-swatch" style="background:#1C1C1E" data-col="#1C1C1E" title="Charcoal"></div>
                <div class="sp-color-swatch" style="background:#C84B44" data-col="#C84B44" title="Coral Accent"></div>
                <div class="sp-color-swatch" style="background:#7CE0D3" data-col="#7CE0D3" title="Mint"></div>
                <div class="sp-color-swatch" style="background:transparent;border:1px dashed #78716C" data-col="transparent" title="No Border"></div>
              </div>
            </div>

            <div class="sp-color-card" id="sp-card-dimensions">
              <span class="sp-color-label">Size & Dimensions (Icons & SVGs)</span>
              <div class="sp-dimension-inputs-row">
                <div class="sp-dimension-input-col">
                  <span class="sp-dim-label">Width</span>
                  <div class="sp-stepper-wrap">
                    <button type="button" class="sp-stepper-btn" id="sp-btn-w-minus">-</button>
                    <input type="number" class="sp-stepper-input" id="sp-input-width" value="24" min="8" max="2000">
                    <button type="button" class="sp-stepper-btn" id="sp-btn-w-plus">+</button>
                  </div>
                </div>
                <div class="sp-dimension-input-col">
                  <span class="sp-dim-label">Height</span>
                  <div class="sp-stepper-wrap">
                    <button type="button" class="sp-stepper-btn" id="sp-btn-h-minus">-</button>
                    <input type="number" class="sp-stepper-input" id="sp-input-height" value="24" min="8" max="2000">
                    <button type="button" class="sp-stepper-btn" id="sp-btn-h-plus">+</button>
                  </div>
                </div>
              </div>
              <div class="sp-scale-presets-row">
                <span class="sp-dim-label">Scale:</span>
                <button type="button" class="sp-scale-chip" data-scale="0.5">0.5x</button>
                <button type="button" class="sp-scale-chip" data-scale="0.75">0.75x</button>
                <button type="button" class="sp-scale-chip sp-active-chip" data-scale="1.0">1x</button>
                <button type="button" class="sp-scale-chip" data-scale="1.25">1.25x</button>
                <button type="button" class="sp-scale-chip" data-scale="1.5">1.5x</button>
                <button type="button" class="sp-scale-chip" data-scale="2.0">2x</button>
                <button type="button" class="sp-scale-chip" data-scale="3.0">3x</button>
              </div>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:8px;flex-wrap:wrap;">
                <label style="display:inline-flex;align-items:center;gap:5px;font-size:10px;color:#57534E;cursor:pointer;">
                  <input type="checkbox" id="sp-toggle-scale-children" checked style="accent-color:#C84B44;" />
                  <span>Scale child fonts &amp; images on resize</span>
                </label>
                <label style="display:inline-flex;align-items:center;gap:5px;font-size:10px;color:#57534E;cursor:pointer;" title="Snap edges & centers to other page components when dragging (hold Alt to temporarily bypass)">
                  <input type="checkbox" id="sp-toggle-snap-guides" checked style="accent-color:#C84B44;" />
                  <span>Magnetic Snap Guides</span>
                </label>
              </div>
            </div>
          </div>

          <details class="sp-advanced-drawer">
            <summary>Advanced (Align, Responsive %, CSS &amp; HTML)</summary>
            <div style="display:flex;flex-direction:column;gap:10px;margin-top:8px;">
              <div class="sp-dimension-inputs-row">
                <div class="sp-dimension-input-col">
                  <span class="sp-dim-label">Font (cqw)</span>
                  <div class="sp-stepper-wrap">
                    <button type="button" class="sp-stepper-btn" id="sp-btn-cqw-minus">-</button>
                    <input type="number" class="sp-stepper-input" id="sp-input-font-cqw" value="2.5" min="0.2" max="40" step="0.1">
                    <button type="button" class="sp-stepper-btn" id="sp-btn-cqw-plus">+</button>
                  </div>
                </div>
                <div class="sp-dimension-input-col">
                  <span class="sp-dim-label">Box / Img (%)</span>
                  <div class="sp-stepper-wrap">
                    <button type="button" class="sp-stepper-btn" id="sp-btn-pct-minus">-</button>
                    <input type="number" class="sp-stepper-input" id="sp-input-width-pct" value="30" min="1" max="100" step="0.5">
                    <button type="button" class="sp-stepper-btn" id="sp-btn-pct-plus">+</button>
                  </div>
                </div>
              </div>
              <button type="button" class="sp-scale-chip" id="sp-btn-lock-container" title="Lock element % coords, cqw font & parent picture aspect-ratio">Lock % + cqw</button>

              <div class="sp-website-palette-bar">
                <div class="sp-website-palette-header">
                  <span class="sp-color-label">Website Colors</span>
                  <div class="sp-website-palette-actions">
                    <button type="button" class="sp-text-arrow-btn" id="sp-btn-drawer-eyedropper" title="Pick color anywhere on screen (Eyedropper)">
                      Pick &rarr;
                    </button>
                    <button type="button" class="sp-text-arrow-btn" id="sp-btn-drawer-open-palette" title="Open full palette picker modal">
                      All Colors &rarr;
                    </button>
                  </div>
                </div>
                <div class="sp-website-swatches-strip" id="sp-drawer-website-swatches"></div>
              </div>

              <div class="sp-visbug-align-bar">
                <span class="sp-color-label">Page Alignment</span>
                <div class="sp-visbug-align-actions">
                  <button type="button" class="sp-text-arrow-btn" data-vb-align="left">Left</button>
                  <button type="button" class="sp-text-arrow-btn" data-vb-align="center">Center</button>
                  <button type="button" class="sp-text-arrow-btn" data-vb-align="right">Right</button>
                  <button type="button" class="sp-text-arrow-btn" data-vb-align="top">Top</button>
                  <button type="button" class="sp-text-arrow-btn" data-vb-align="middle">Middle</button>
                  <button type="button" class="sp-text-arrow-btn" data-vb-align="bottom">Bottom</button>
                </div>
              </div>

              <div class="sp-css-quick-box">
                <span class="sp-color-label">Element CSS Rules</span>
                <div class="sp-css-quick-row">
                  <input type="text" class="sp-input" id="sp-element-css" placeholder="e.g. font-size: 20px; font-weight: bold;">
                  <button type="button" class="sp-text-arrow-btn" id="sp-btn-apply-css">Apply →</button>
                </div>
              </div>

              <div class="sp-transform-code-box">
                <div class="sp-transform-code-header">
                  <span class="sp-color-label">Transform Element Code</span>
                  <button type="button" class="sp-text-arrow-btn" id="sp-btn-apply-transform">Apply Code →</button>
                </div>
                <textarea class="sp-transform-textarea" id="sp-transform-code" placeholder="<div>...</div> or text" rows="3"></textarea>
                <div class="sp-transform-code-footer">
                  <span class="sp-transform-hint">Edits HTML/text live.</span>
                  <button type="button" class="sp-text-arrow-btn" id="sp-btn-reset-transform">Reset →</button>
                </div>
              </div>
            </div>
          </details>
        </div>
      </div>
    </div>

    <!-- Global Toast Notification -->
    <div id="sp-toast"><span id="sp-toast-text"></span></div>
  `;

  root.style.display = "none";

  function ensureRootAttached() {
    if (!root.parentNode || !document.contains(root)) {
      const mountTarget = document.body || document.documentElement;
      mountTarget.appendChild(root);
    }
    // Also ensure #sp-panel is ready
    if (SP.panel && SP.panel.ensurePanelAttached) {
      SP.panel.ensurePanelAttached();
    }
  }

  ensureRootAttached();

  /* ── Element References ── */
  const sidebarDock = root.querySelector("#sp-sidebar-dock");
  const drawer = root.querySelector("#sp-drawer");
  const codeModal = root.querySelector("#sp-code-modal");
  const contextMenu = root.querySelector("#sp-context-menu");
  const dockCaptureBtn = root.querySelector("#sp-dock-capture");
  const dockPowerBtn = root.querySelector("#sp-dock-power");
  const dockUndoBtn = root.querySelector("#sp-dock-undo");

  /* ── Single Popup Manager ── */
  function closeAllPopups(except = null) {
    if (drawer && except !== "drawer") drawer.classList.remove("sp-open");
    if (codeModal && except !== "codeModal") codeModal.style.display = "none";
    if (contextMenu && except !== "contextMenu") contextMenu.style.display = "none";
    const panel = document.getElementById("sp-panel");
    if (panel && except !== panel && except !== "panel") panel.classList.remove("sp-open");
    const palModal = document.getElementById("sp-palette-modal");
    if (palModal && except !== "paletteModal") {
      palModal.classList.remove("sp-palette-open");
      palModal.style.setProperty("display", "none", "important");
    }
  }

  /* ── Sidebar Dock UI & Mode Switching ── */
  function syncDockUI(mode) {
    sidebarDock.querySelectorAll(".sp-dock-btn").forEach(b => {
      if (b.dataset.tool) {
        b.classList.toggle("sp-dock-active", b.dataset.tool === mode);
      }
    });
  }

  function turnOnStylePeek(mode = "inspect") {
    ensureRootAttached();
    root.style.setProperty("display", "block", "important");

    sidebarDock.style.setProperty("display", "flex", "important");
    sidebarDock.style.setProperty("visibility", "visible", "important");
    sidebarDock.style.setProperty("opacity", "1", "important");
    sidebarDock.style.setProperty("pointer-events", "auto", "important");

    // Reset position if off-screen
    const dockRect = sidebarDock.getBoundingClientRect();
    if (dockRect.right < 40 || dockRect.left > window.innerWidth || dockRect.bottom < 40 || dockRect.top > window.innerHeight) {
      sidebarDock.style.top = "76px";
      sidebarDock.style.right = "18px";
      sidebarDock.style.left = "auto";
    }

    state.isEnabled = true;
    state.activeToolMode = mode;
    syncDockUI(mode);
    window.dispatchEvent(new CustomEvent("stylepeek:launched", { detail: { mode } }));

    document.body.classList.toggle("sp-mode-move", mode === "move");

    if (mode === "inspect") {
      showToast("Inspect mode active — click any element to inspect & preview");
    } else if (mode === "move") {
      showToast("Move mode active — drag any layer freely across the site");
    } else if (mode === "resize") {
      showToast("Resize mode active — drag element corners to stretch");
    } else if (mode === "style") {
      showToast("Colors & style drawer active");
      if (state.selectedEl) {
        closeAllPopups("drawer");
        drawer.classList.add("sp-open");
      }
    } else if (mode === "palette") {
      showToast("Website Color Palette active");
      if (typeof window.openPaletteModal === "function") window.openPaletteModal();
    } else if (mode === "draw") {
      closeAllPopups();
      if (typeof window.spActivateDrawMode === "function") window.spActivateDrawMode();
    }
    if (mode !== "draw" && typeof window.spDeactivateDrawMode === "function" && SP.drawPinpoint?.isActive?.()) {
      window.spDeactivateDrawMode(false);
    }
  }

  function turnOffStylePeek() {
    if (isMobileTaskbarMode) setMobileTaskbarMode(false);
    state.isEnabled = false;
    state.activeToolMode = null;
    syncDockUI(null);
    window.dispatchEvent(new CustomEvent("stylepeek:closed"));
    document.body.classList.remove("sp-mode-move");
    if (typeof window.clearPassthroughFrontNodes === "function") window.clearPassthroughFrontNodes();
    if (typeof window.clearMultiSelection === "function") window.clearMultiSelection();
    state.isDeepLayerMode = false;
    state.selectedEl = null;
    closeAllPopups();

    const hoverBox = root.querySelector("#sp-hover-box");
    const hoverLbl = root.querySelector("#sp-hover-label");
    const selectBox = root.querySelector("#sp-select-box");
    if (hoverBox) hoverBox.style.display = "none";
    if (hoverLbl) hoverLbl.style.display = "none";
    if (selectBox) selectBox.style.display = "none";

    root.style.display = "none";
    showToast("StylePeek Studio closed");
  }

  /* ── Draggable Sidebar Dock ── */
  function initDraggableDock() {
    const handle = root.querySelector("#sp-dock-handle");
    let isDraggingDock = false, dockOffsetX = 0, dockOffsetY = 0;
    let dragStartX = 0, dragStartY = 0, pendingDrag = false, suppressNextClick = false;

    function beginDockDrag(clientX, clientY) {
      isDraggingDock = true;
      const rect = sidebarDock.getBoundingClientRect();
      dockOffsetX = clientX - rect.left;
      dockOffsetY = clientY - rect.top;
      sidebarDock.style.setProperty("right", "auto", "important");
      sidebarDock.style.setProperty("bottom", "auto", "important");
      sidebarDock.style.setProperty("left", `${rect.left}px`, "important");
      sidebarDock.style.setProperty("top", `${rect.top}px`, "important");
      if (handle) handle.style.cursor = "grabbing";
    }

    // Grabbing the top handle starts dragging immediately; dragging anywhere on the dock (>5px) also moves it
    sidebarDock.addEventListener("pointerdown", e => {
      if (isMobileTaskbarMode) return;
      if (e.button !== undefined && e.button !== 0) return;
      e.stopPropagation();
      const onHandle = handle && (e.target === handle || handle.contains(e.target));
      if (onHandle || e.target === sidebarDock) {
        beginDockDrag(e.clientX, e.clientY);
        e.preventDefault();
      } else {
        pendingDrag = true;
        dragStartX = e.clientX;
        dragStartY = e.clientY;
      }
    });

    sidebarDock.addEventListener("click", e => {
      if (suppressNextClick) {
        suppressNextClick = false;
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);

    window.addEventListener("pointermove", e => {
      if (pendingDrag && !isDraggingDock) {
        if (Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY) >= 6) {
          pendingDrag = false;
          suppressNextClick = true;
          beginDockDrag(dragStartX, dragStartY);
        }
      }
      if (!isDraggingDock) return;
      const dockW = sidebarDock.offsetWidth || 54;
      const dockH = sidebarDock.offsetHeight || 200;
      const maxX = Math.max(8, window.innerWidth - dockW - 8);
      const maxY = Math.max(8, window.innerHeight - Math.min(dockH, window.innerHeight - 48) - 8);
      const newX = Math.max(8, Math.min(maxX, e.clientX - dockOffsetX));
      const newY = Math.max(8, Math.min(maxY, e.clientY - dockOffsetY));
      sidebarDock.style.setProperty("left", `${newX}px`, "important");
      sidebarDock.style.setProperty("top", `${newY}px`, "important");
    }, true);

    window.addEventListener("pointerup", () => {
      pendingDrag = false;
      if (isDraggingDock) {
        isDraggingDock = false;
        if (handle) handle.style.cursor = "grab";
        setTimeout(() => { suppressNextClick = false; }, 50);
      }
    }, true);
  }

  /* ── Dock Buttons Setup ── */
  function initDockButtons() {
    sidebarDock.querySelectorAll(".sp-dock-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        if (window.spPlayKeyClick) window.spPlayKeyClick(180);
        const tool = btn.dataset.tool;
        if (!tool) return;

        if (tool === "inspect" && state.activeToolMode === "inspect") {
          if (typeof window.turnOffInspectFeatures === "function") {
            window.turnOffInspectFeatures();
          }
          return;
        }

        if (tool === "delete" && state.activeToolMode === "delete") {
          state.activeToolMode = "inspect";
          syncDockUI("inspect");
          showToast("Delete mode off");
          return;
        }

        if (tool === "draw" && state.activeToolMode === "draw") {
          if (typeof window.spDeactivateDrawMode === "function") window.spDeactivateDrawMode(false);
          return;
        }

        if (tool !== "draw" && typeof window.spDeactivateDrawMode === "function" && SP.drawPinpoint?.isActive?.()) {
          window.spDeactivateDrawMode(false);
        }

        state.activeToolMode = tool;
        syncDockUI(tool);
        document.body.classList.toggle("sp-mode-move", tool === "move");
        if (!state.selectedEl && SP.lastSelectedEl && document.contains(SP.lastSelectedEl)) {
          state.selectedEl = SP.lastSelectedEl;
        }
        if (state.selectedEl && typeof window.updateSelectBox === "function") {
          window.updateSelectBox(state.selectedEl);
        }

        if (tool === "inspect") {
          showToast("Inspect mode active — click any element to preview");
        } else if (tool === "move") {
          showToast("Move mode active — drag any layer freely");
        } else if (tool === "resize") {
          showToast("Stretch / Resize mode active — drag element corners");
        } else if (tool === "add") {
          closeAllPopups();
          showToast("Click blank space to add text, or drop an image file");
        } else if (tool === "style") {
          const isOpen = drawer.classList.contains("sp-open");
          closeAllPopups();
          if (!isOpen) drawer.classList.add("sp-open");
        } else if (tool === "palette") {
          const palEl = document.getElementById("sp-palette-modal");
          const wasOpen = Boolean(palEl && palEl.classList.contains("sp-palette-open"));
          closeAllPopups("paletteModal");
          if (wasOpen) {
            if (typeof window.closePaletteModal === "function") window.closePaletteModal();
          } else {
            if (typeof window.openPaletteModal === "function") window.openPaletteModal();
          }
        } else if (tool === "draw") {
          closeAllPopups();
          if (typeof window.spActivateDrawMode === "function") window.spActivateDrawMode();
        } else if (tool === "delete") {
          showToast("Delete mode active — click any element to delete (Ctrl+Z to undo)");
        }
      });
    });

    dockUndoBtn?.addEventListener("click", () => {
      if (typeof window.performUndo === "function") window.performUndo();
    });

    dockCaptureBtn?.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (window.spPlayKeyClick) window.spPlayKeyClick(200);
      if (typeof window.captureAndCopyPinpoint === "function") {
        window.captureAndCopyPinpoint();
      } else if (SP.scrollPinpoint && typeof SP.scrollPinpoint.captureAndCopyPinpoint === "function") {
        SP.scrollPinpoint.captureAndCopyPinpoint();
      }
    });

    dockPowerBtn?.addEventListener("click", () => {
      if (window.spPlayKeyClick) window.spPlayKeyClick(140);
      turnOffStylePeek();
    });

    root.querySelector("#sp-drawer-close")?.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      drawer.classList.remove("sp-open");
      if (window.spPlayKeyClick) window.spPlayKeyClick(140);
    });
  }

  /* ── Window PostMessage API Bridge ── */
  window.addEventListener("message", e => {
    if (!e.data || typeof e.data !== "object") return;
    if (e.data.type === "STYLEPEEK_TURN_ON") {
      turnOnStylePeek(e.data.mode || "inspect");
    } else if (e.data.type === "STYLEPEEK_TURN_OFF") {
      turnOffStylePeek();
    } else if (e.data.type === "STYLEPEEK_OPEN_ADD") {
      if (!state.isEnabled) turnOnStylePeek("inspect");
      state.activeToolMode = "add";
      syncDockUI("add");
      closeAllPopups();
      showToast("Click blank space to add text, or drag an image to drop");
    } else if (e.data.type === "STYLEPEEK_SELECT") {
      if (!state.isEnabled) turnOnStylePeek("inspect");
      const target = e.data.selector ? document.querySelector(e.data.selector) : null;
      if (target && typeof window.selectElement === "function") window.selectElement(target);
    }
  });

  /* ── Global Keyboard Shortcuts (Capture phase so host page/React cannot swallow Ctrl+Z) ── */
  window.addEventListener("keydown", e => {
    const tag = (e.target && e.target.tagName ? e.target.tagName : "").toLowerCase();
    const isTyping = tag === "input" || tag === "textarea" || Boolean(e.target && e.target.isContentEditable) || Boolean(SP.activeEditingNode);
    const isUndoKey = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.code === "KeyZ" || (e.key && e.key.toLowerCase() === "z"));

    // Allow Ctrl+Z / Cmd+Z to restore persisted StylePeek deletions even after page refresh (when StylePeek dock is closed)
    if (!state.isEnabled) {
      if (!isTyping && isUndoKey) {
        const hasUndoable = (state.undoStack && state.undoStack.length > 0) ||
          (typeof window.hasPersistedDeletes === "function" && window.hasPersistedDeletes());
        if (hasUndoable && typeof window.performUndo === "function") {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          ensureRootAttached();
          if (sidebarDock) sidebarDock.style.setProperty("display", "none", "important");
          root.style.setProperty("display", "block", "important");
          window.performUndo();
        }
      }
      return;
    }

    if (e.key === "Escape") {
      if (SP.drawPinpoint && typeof SP.drawPinpoint.isActive === "function" && SP.drawPinpoint.isActive()) {
        SP.drawPinpoint.deactivate(false);
        return;
      }
      if (codeModal && codeModal.style.display !== "none") {
        if (typeof window.closeCodeModal === "function") window.closeCodeModal();
        return;
      }
      if (drawer && drawer.classList.contains("sp-open")) {
        drawer.classList.remove("sp-open");
        return;
      }
      const panel = document.getElementById("sp-panel");
      if (panel && panel.classList.contains("sp-open")) {
        if (typeof window.spClosePanel === "function") window.spClosePanel();
        return;
      }
      if (state.activeToolMode === "inspect") {
        if (typeof window.turnOffInspectFeatures === "function") window.turnOffInspectFeatures();
      } else {
        turnOffStylePeek();
      }
      return;
    }

    if (isTyping) return;

    if (isUndoKey) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      if (SP.drawPinpoint?.isActive?.() && typeof window.spUndoDrawStroke === "function" && window.spUndoDrawStroke()) {
        return;
      }
      if (typeof window.performUndo === "function") window.performUndo();
      return;
    }

    const isRedoKey = (e.ctrlKey || e.metaKey) && !e.altKey && (
      (!e.shiftKey && (e.code === "KeyY" || (e.key && e.key.toLowerCase() === "y"))) ||
      (e.shiftKey && (e.code === "KeyZ" || (e.key && e.key.toLowerCase() === "z")))
    );
    if (isRedoKey) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      if (typeof window.performRedo === "function") window.performRedo();
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
      e.preventDefault();
      if (typeof window.selectAllElements === "function") window.selectAllElements();
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "x") {
      if (state.selectedEl || SP.lastSelectedEl) {
        e.preventDefault();
        if (typeof window.cutElementNodeTemporary === "function") {
          window.cutElementNodeTemporary(state.selectedEl || SP.lastSelectedEl);
        }
      }
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c") {
      if (typeof window.copySelectedElement === "function") window.copySelectedElement();
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v") {
      if (typeof window.pasteClipboardElement === "function") window.pasteClipboardElement();
      return;
    }

    if (e.key === "[") {
      e.preventDefault();
      if (state.selectedEl && typeof window.moveElementToBackArray === "function") {
        window.moveElementToBackArray(state.selectedEl);
      }
      return;
    }

    if (e.key === "]") {
      e.preventDefault();
      if (state.selectedEl && typeof window.bringElementToFrontArray === "function") {
        window.bringElementToFrontArray(state.selectedEl);
      }
      return;
    }

    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
      if (state.selectedEl || state.multiSelectedEls.size > 0) {
        e.preventDefault();
        const step = e.shiftKey ? 50 : 10;
        if (typeof window.nudgeSelectedElements === "function") {
          window.nudgeSelectedElements(e.key, step);
        }
        return;
      }
    }

    if (e.ctrlKey && e.code === "Backquote") {
      e.preventDefault();
      e.stopPropagation();
      if (typeof window.spToggleLockElement === "function") window.spToggleLockElement();
      return;
    }

    if (e.altKey && e.key.toLowerCase() === "c") {
      e.preventDefault();
      if (typeof window.captureAndCopyPinpoint === "function") window.captureAndCopyPinpoint();
      return;
    }

    if (e.key.toLowerCase() === "i") {
      e.preventDefault();
      turnOnStylePeek("inspect");
    } else if (e.key.toLowerCase() === "m") {
      e.preventDefault();
      turnOnStylePeek("move");
    } else if (e.key.toLowerCase() === "s") {
      e.preventDefault();
      turnOnStylePeek("resize");
    } else if (e.key.toLowerCase() === "f") {
      e.preventDefault();
      turnOnStylePeek("draw");
    } else if (e.key.toLowerCase() === "c") {
      e.preventDefault();
      turnOnStylePeek("style");
    } else if (e.key.toLowerCase() === "p") {
      e.preventDefault();
      if (typeof window.togglePaletteModal === "function") window.togglePaletteModal();
    } else if (e.key.toLowerCase() === "d" || e.key === "Delete" || e.key === "Backspace") {
      if (state.selectedEl) {
        e.preventDefault();
        if (typeof window.deleteElementNode === "function") window.deleteElementNode(state.selectedEl);
      }
    }
  }, true);

  /* ── Native Inspect-Element Mobile Emulation (via chrome.debugger CDP) ── */
  let isMobileTaskbarMode = false;
  let mobileWidthPx = 393;
  let mobileHeightPx = 852;

  function setMobileTaskbarMode(enable, w = mobileWidthPx, h = mobileHeightPx) {
    isMobileTaskbarMode = enable;
    state.useResponsiveUnits = enable;
    mobileWidthPx = w;
    mobileHeightPx = h;

    if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage) {
      chrome.runtime.sendMessage(
        { action: "setNativeMobileEmulation", enable, width: mobileWidthPx, height: mobileHeightPx },
        (resp) => {
          if (chrome.runtime.lastError || !resp?.ok) {
            if (enable) showToast("Tip: Close DevTools or press Ctrl+Shift+M for native mobile view", 3000);
          }
        }
      );
    }

    if (root) {
      root.classList.toggle("sp-mobile-view", enable);
    }
    const modeBtn = root.querySelector("#sp-dock-view-mode");
    if (modeBtn) {
      modeBtn.innerHTML = enable ? SP_ICONS.desktop : SP_ICONS.mobile;
      modeBtn.title = enable ? "Exit Native Mobile Emulation" : "Switch to Native Mobile Emulation (393×852)";
    }
  }

  /* ── Responsive vw / dvh Screenshot Overlay & AI Spec Builder ── */
  function spBuildResponsiveLayoutSpec() {
    const vw = Math.max(1, window.innerWidth || 390);
    const vh = Math.max(1, window.innerHeight || 844);
    const edited = Array.from(document.querySelectorAll('[data-sp-responsive-edited="true"]'));
    if (!edited.length && state.selectedEl) edited.push(state.selectedEl);
    const lines = [
      `# Responsive Mobile Layout Spec (${vw}x${vh} — 100vw x 100dvh)`,
      `URL: ${location.href}`,
      `Units: viewport-relative (vw / dvh) so layout scales across mobile screens.`,
      ""
    ];
    for (const el of edited) {
      if (!el || (window.isOwn && window.isOwn(el))) continue;
      const r = el.getBoundingClientRect();
      const cs = window.getComputedStyle(el);
      const sel = window.getElementSelector ? window.getElementSelector(el) : el.tagName.toLowerCase();
      const leftVw = ((r.left / vw) * 100).toFixed(1);
      const topDvh = ((r.top / vh) * 100).toFixed(1);
      const widthVw = ((r.width / vw) * 100).toFixed(1);
      const heightDvh = ((r.height / vh) * 100).toFixed(1);
      const fontDvh = ((parseFloat(cs.fontSize) / vh) * 100).toFixed(2);
      const tr = el.style.getPropertyValue("translate") || "none";
      lines.push(`- \`${sel}\`: pos=(${leftVw}vw, ${topDvh}dvh), size=(${widthVw}vw × ${heightDvh}dvh), font=${fontDvh}dvh, translate=${tr}`);
    }
    return lines.join("\n");
  }

  function spToggleResponsiveScreenshotOverlay() {
    const existing = document.getElementById("sp-responsive-stamp-layer");
    if (existing) {
      existing.remove();
      return false;
    }
    const vw = Math.max(1, window.innerWidth || 390);
    const vh = Math.max(1, window.innerHeight || 844);
    const layer = document.createElement("div");
    layer.id = "sp-responsive-stamp-layer";
    layer.setAttribute("data-sp-ui", "true");
    layer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483645;";

    const header = document.createElement("div");
    header.textContent = `RESPONSIVE VIEWPORT · ${vw}×${vh} (100vw × 100dvh)`;
    header.style.cssText = "position:fixed;top:6px;left:6px;background:rgba(20,20,23,0.9);color:#7CE0D3;border:1px solid #2A6F66;font:700 10px/1 monospace;padding:4px 7px;border-radius:6px;";
    layer.appendChild(header);

    const edited = Array.from(document.querySelectorAll('[data-sp-responsive-edited="true"]'));
    if (!edited.length && state.selectedEl) edited.push(state.selectedEl);
    for (const el of edited) {
      if (!el || (window.isOwn && window.isOwn(el))) continue;
      const r = el.getBoundingClientRect();
      const leftVw = ((r.left / vw) * 100).toFixed(1);
      const topDvh = ((r.top / vh) * 100).toFixed(1);
      const widthVw = ((r.width / vw) * 100).toFixed(1);
      const heightDvh = ((r.height / vh) * 100).toFixed(1);
      const tag = document.createElement("div");
      tag.textContent = `${leftVw}vw, ${topDvh}dvh · ${widthVw}vw×${heightDvh}dvh`;
      tag.style.cssText = `position:fixed;left:${Math.max(4, Math.min(vw - 180, r.left))}px;top:${Math.max(26, r.top - 18)}px;background:#18181B;color:#FAF9F6;border:1px solid #C84B44;font:700 9.5px/1 monospace;padding:3px 6px;border-radius:4px;white-space:nowrap;`;
      layer.appendChild(tag);
    }
    document.body.appendChild(layer);
    return true;
  }

  /* ── Real Per-Element Lock (Ctrl+`) & Reset Selected Element ── */
  function spToggleLockElement(target) {
    const el = target || state.selectedEl;
    if (!el || el.nodeType !== 1) {
      showToast("Select an element first to lock/unlock");
      return false;
    }
    const nextLocked = el.getAttribute("data-sp-locked") !== "true";
    if (nextLocked) {
      el.setAttribute("data-sp-locked", "true");
    } else {
      el.removeAttribute("data-sp-locked");
    }
    const lockBtn = document.getElementById("sp-lock-btn");
    if (lockBtn) lockBtn.innerHTML = nextLocked ? "🔒 Locked" : "🔓 Lock";
    if (typeof window.updateSelectBox === "function") window.updateSelectBox(el);
    if (window.spPlayKeyClick) window.spPlayKeyClick(nextLocked ? 140 : 210);
    showToast(nextLocked ? "🔒 Element locked (Ctrl+` to unlock)" : "🔓 Element unlocked");
    return nextLocked;
  }

  function spResetSelectedElement(target) {
    const el = target || state.selectedEl;
    if (!el || el.nodeType !== 1) {
      showToast("Select an element first to reset");
      return false;
    }
    state.undoStack.push({
      type: "style",
      node: el,
      oldStyle: el.getAttribute("style") || ""
    });
    if (el._spOrigScaleState && typeof el._spOrigScaleState.oldStyle === "string") {
      if (el._spOrigScaleState.oldStyle) el.setAttribute("style", el._spOrigScaleState.oldStyle);
      else el.removeAttribute("style");
      delete el._spOrigScaleState;
    } else {
      el.removeAttribute("style");
    }
    el._spTranslate = { x: 0, y: 0 };
    el.removeAttribute("data-sp-locked");
    el.removeAttribute("data-sp-responsive-edited");
    if (typeof window.updateSelectBox === "function") window.updateSelectBox(el);
    showToast("Reset element styles & position (Ctrl+Z to undo)");
    return true;
  }

  window.spToggleLockElement = spToggleLockElement;
  window.spResetSelectedElement = spResetSelectedElement;

  window.spBuildResponsiveLayoutSpec = spBuildResponsiveLayoutSpec;
  window.spToggleResponsiveScreenshotOverlay = spToggleResponsiveScreenshotOverlay;

  function syncMobileAdjuster() {
    // Removed white bottom bar per user request
  }
  window.syncMobileAdjuster = syncMobileAdjuster;

  function initMobileTaskbar() {
    const modeBtn = root.querySelector("#sp-dock-view-mode");
    modeBtn?.addEventListener("click", () => {
      setMobileTaskbarMode(!isMobileTaskbarMode);
      if (window.spPlayKeyClick) window.spPlayKeyClick(200);
      showToast(isMobileTaskbarMode ? "Mobile Phone View active — dock is outside the phone" : "Returned to Desktop View");
    });
  }

  /* ── Bootstrap Studio Submodules ── */
  initDraggableDock();
  initDockButtons();
  initMobileTaskbar();

  if (typeof window.initInspect === "function") window.initInspect();
  if (typeof window.initScrollPinpoint === "function") window.initScrollPinpoint();
  if (typeof window.initMove === "function") window.initMove();
  if (typeof window.initTransform === "function") window.initTransform();
  if (typeof window.initStyle === "function") window.initStyle();
  if (typeof window.initDeepLayers === "function") window.initDeepLayers();
  if (typeof window.initTechCapture === "function") window.initTechCapture();
  if (typeof window.ensurePaletteModalAttached === "function") window.ensurePaletteModalAttached();

  /* ── Export ── */
  SP.core = {
    ensureRootAttached,
    syncDockUI,
    turnOnStylePeek,
    turnOffStylePeek,
    closeAllPopups
  };

  window.ensureRootAttached = ensureRootAttached;
  window.syncDockUI = syncDockUI;
  window.turnOnStylePeek = turnOnStylePeek;
  window.turnOffStylePeek = turnOffStylePeek;
  window.closeAllPopups = closeAllPopups;
})();
