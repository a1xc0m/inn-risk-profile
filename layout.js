"use strict";

{
  const storageKey = "inn-risk-layout";
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(storageKey));
  } catch {
    saved = null;
  }
  const preferences = {
    theme: saved?.theme === "dark" ? "dark" : "light",
    panels: saved?.panels && typeof saved.panels === "object" ? saved.panels : {},
  };
  document.documentElement.dataset.theme = preferences.theme;

  function savePreferences() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(preferences));
    } catch {
      // The controls also work when browser storage is unavailable.
    }
  }

  function panelButton(className, icon) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.innerHTML = icon;
    return button;
  }

  function configurePanel(panel) {
    const heading = panel.querySelector(".panel-header");
    const body = panel.querySelector(".panel-body");
    const title = document.getElementById(panel.getAttribute("aria-labelledby")).textContent.trim();
    const state = preferences.panels[panel.id] ??= {};
    const controls = document.createElement("div");
    controls.className = "panel-controls";

    const toggle = panelButton("panel-control panel-toggle", '<span class="chevron" aria-hidden="true"></span>');
    toggle.setAttribute("aria-controls", body.id);
    const reset = panelButton("panel-control panel-reset", '<span aria-hidden="true">↺</span>');
    reset.title = "Сбросить размер";
    reset.setAttribute("aria-label", `Сбросить размер блока «${title}»`);
    const grip = panelButton("panel-grip", "");
    grip.title = "Потяните за угол, чтобы изменить размер";
    grip.setAttribute("aria-label", `Изменить размер блока «${title}»`);
    grip.setAttribute("aria-describedby", "resize-instructions");
    controls.append(reset, toggle);
    heading.append(controls);
    panel.append(grip);

    function renderSize() {
      const sized = Number.isFinite(state.width) && Number.isFinite(state.bodyHeight);
      panel.toggleAttribute("data-sized", sized);
      reset.hidden = !sized || body.hidden;
      if (sized) {
        panel.style.setProperty("--panel-width", `${state.width}px`);
        panel.style.setProperty("--panel-body-height", `${state.bodyHeight}px`);
      } else {
        panel.style.removeProperty("--panel-width");
        panel.style.removeProperty("--panel-body-height");
      }
    }

    function setCollapsed(collapsed) {
      state.collapsed = collapsed;
      panel.toggleAttribute("data-collapsed", collapsed);
      body.hidden = collapsed;
      grip.hidden = collapsed;
      toggle.setAttribute("aria-expanded", String(!collapsed));
      toggle.title = collapsed ? "Развернуть блок" : "Свернуть блок";
      toggle.setAttribute("aria-label", `${toggle.title} «${title}»`);
      renderSize();
    }

    function changeSize(width, bodyHeight) {
      const availableWidth = panel.parentElement.clientWidth;
      state.width = Math.min(availableWidth, Math.max(Math.min(340, availableWidth), Math.round(width)));
      state.bodyHeight = Math.max(72, Math.round(bodyHeight));
      renderSize();
    }

    function resetSize() {
      delete state.width;
      delete state.bodyHeight;
      renderSize();
      savePreferences();
    }

    toggle.addEventListener("click", () => {
      setCollapsed(!body.hidden);
      savePreferences();
    });
    reset.addEventListener("click", () => {
      resetSize();
      toggle.focus();
    });

    let drag;
    grip.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || drag) return;
      drag = {
        pointerId: event.pointerId,
        x: event.pageX,
        y: event.pageY,
        width: panel.getBoundingClientRect().width,
        height: body.getBoundingClientRect().height,
      };
      grip.setPointerCapture(event.pointerId);
      panel.setAttribute("data-resizing", "");
    });
    grip.addEventListener("pointermove", (event) => {
      if (event.pointerId !== drag?.pointerId) return;
      const deltaX = event.pageX - drag.x;
      const deltaY = event.pageY - drag.y;
      if (deltaX || deltaY || drag.moved) {
        drag.moved = true;
        changeSize(drag.width + deltaX, drag.height + deltaY);
      }
    });
    grip.addEventListener("lostpointercapture", () => {
      drag = null;
      panel.removeAttribute("data-resizing");
      savePreferences();
    });
    grip.addEventListener("dblclick", resetSize);
    grip.addEventListener("keydown", (event) => {
      if (event.key === "Home") {
        event.preventDefault();
        resetSize();
        return;
      }
      const offsets = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (!Object.hasOwn(offsets, event.key)) return;
      event.preventDefault();
      const [x, y] = offsets[event.key];
      changeSize(panel.getBoundingClientRect().width + x * 24, body.getBoundingClientRect().height + y * 24);
      savePreferences();
    });

    setCollapsed(state.collapsed === true);
    return () => {
      if (!body.hidden) return;
      setCollapsed(false);
      savePreferences();
    };
  }

  document.addEventListener("DOMContentLoaded", () => {
    const themeSwitch = document.querySelector(".theme-switch");
    const themeOptions = themeSwitch.querySelectorAll("button[data-theme-option]");
    function showTheme() {
      document.documentElement.dataset.theme = preferences.theme;
      for (const button of themeOptions) {
        button.setAttribute("aria-pressed", String(button.dataset.themeOption === preferences.theme));
      }
    }
    themeSwitch.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-theme-option]");
      if (!button) return;
      preferences.theme = button.dataset.themeOption;
      showTheme();
      savePreferences();
    });
    showTheme();
    themeSwitch.hidden = false;

    const expandPanel = new Map();
    for (const panel of document.querySelectorAll("[data-panel]")) expandPanel.set(panel.id, configurePanel(panel));
    document.querySelector('a[href="#examples"]').addEventListener("click", expandPanel.get("examples"));
    document.querySelector("#report").addEventListener("resultready", expandPanel.get("result-panel"));
  });
}
