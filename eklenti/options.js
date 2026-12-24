const shortcutList = document.querySelector("#shortcuts");
const ruleList = document.querySelector("#rules");
const message = document.querySelector("#message");
const fields = [...document.querySelectorAll("[data-setting]")];
const fixedShortcuts = speedDefaults.shortcuts.length;

const keyLabel = key => key === " " ? "Boşluk" : key.length === 1 ? key.toUpperCase() : key;

function create(tag, properties, label) {
  const element = Object.assign(document.createElement(tag), properties);
  if (label) element.setAttribute("aria-label", label);
  return element;
}

function removeButton(row) {
  const button = create("button", { type: "button", textContent: "×", className: "remove" }, "Sil");
  button.addEventListener("click", () => row.remove());
  return button;
}

function addShortcut({ action, key = "", value = 1 }, removable) {
  const row = create("div", { className: "shortcut" });
  const select = create("select", { disabled: !removable }, "İşlem");
  for (const [name, { label }] of Object.entries(speedActions)) select.append(new Option(label, name));
  select.value = action;
  const input = create("input", { readOnly: true, value: keyLabel(key), placeholder: "Tuş" }, "Tuş");
  input.dataset.key = key;
  input.addEventListener("keydown", event => {
    if (event.key === "Tab" || event.ctrlKey || event.altKey || event.metaKey || ["Shift", "Control", "Alt", "Meta", "AltGraph", "CapsLock", "Dead"].includes(event.key)) return;
    event.preventDefault();
    input.dataset.key = ["Backspace", "Escape"].includes(event.key) ? "" : event.key.toLowerCase();
    input.value = keyLabel(input.dataset.key);
  });
  const number = create("input", { type: "number", min: "0.01", max: "1000", step: "any", value: String(value), required: true }, "Değer");
  const refresh = () => { number.hidden = !speedActions[select.value].unit; };
  select.addEventListener("change", refresh);
  refresh();
  row.append(select, input, number);
  if (removable) row.append(removeButton(row));
  shortcutList.append(row);
  return input;
}

function addRule({ pattern = "", disable = false, speed = null }) {
  const row = create("div", { className: "rule" });
  const input = create("input", { value: pattern, placeholder: "example.com", spellcheck: false }, "Site");
  row.append(input, create("input", { type: "checkbox", checked: disable }, "Bu sitede kapat"),
    create("input", { type: "number", min: "0.07", max: "16", step: "any", placeholder: "genel", value: speed ?? "" }, "Hız"), removeButton(row));
  ruleList.append(row);
  return input;
}

function show(settings) {
  shortcutList.replaceChildren();
  ruleList.replaceChildren();
  settings.shortcuts.forEach((shortcut, index) => addShortcut(shortcut, index >= fixedShortcuts));
  settings.rules.forEach(addRule);
  for (const field of fields) {
    if (field.type === "checkbox") field.checked = settings[field.dataset.setting];
    else field.value = settings[field.dataset.setting];
  }
}

function openTab(name) {
  for (const tab of document.querySelectorAll("[role=tab]")) {
    const selected = tab.getAttribute("aria-controls") === name;
    tab.setAttribute("aria-selected", String(selected));
    document.getElementById(tab.getAttribute("aria-controls")).hidden = !selected;
  }
}

function fail(field, text) {
  openTab(field.closest("[role=tabpanel]").id);
  field.classList.add("invalid");
  field.focus();
  message.className = "error";
  message.textContent = text;
  return null;
}

function read() {
  document.querySelectorAll(".invalid").forEach(field => field.classList.remove("invalid"));
  const settings = {};
  for (const field of fields) {
    if (field.type === "number" && !field.checkValidity()) return fail(field, "Bu sayı geçerli aralıkta değil.");
    settings[field.dataset.setting] = field.type === "checkbox" ? field.checked : field.type === "number" ? field.valueAsNumber : field.value;
  }
  const keys = new Set();
  settings.shortcuts = [];
  for (const row of shortcutList.children) {
    const [select, input, number] = row.children;
    const { key } = input.dataset;
    if (key && keys.has(key)) return fail(input, "Aynı tuş iki kez kullanılmış: " + keyLabel(key));
    keys.add(key);
    const { unit } = speedActions[select.value];
    if (unit && !number.checkValidity()) return fail(number, "Kısayol değeri geçersiz.");
    settings.shortcuts.push({ action: select.value, key, ...unit && { value: number.valueAsNumber } });
  }
  settings.rules = [];
  for (const row of ruleList.children) {
    const [input, disable, speed] = row.children;
    let pattern = input.value.trim();
    if (!pattern) continue;
    try { if (!rulePattern(pattern)) pattern = pattern.replace(/^https?:\/\//i, "").replace(/\/.*$/, ""); }
    catch { return fail(input, "Düzenli ifade geçersiz."); }
    if (!speed.checkValidity()) return fail(speed, "Hız 0.07 ile 16 arasında olmalı.");
    settings.rules.push({ pattern, disable: disable.checked, speed: speed.value ? speed.valueAsNumber : null });
  }
  return settings;
}

for (const tab of document.querySelectorAll("[role=tab]")) {
  tab.addEventListener("click", () => openTab(tab.getAttribute("aria-controls")));
}
document.querySelector("#add-shortcut").addEventListener("click", () => addShortcut({ action: "faster", value: 0.1 }, true).focus());
document.querySelector("#add-rule").addEventListener("click", () => addRule({}).focus());
document.querySelector("#restore").addEventListener("click", () => {
  show(speedDefaults);
  message.className = "";
  message.textContent = "Kaydet'e basınca uygulanır.";
});
document.querySelector("#save").addEventListener("click", async () => {
  const settings = read();
  if (!settings) return;
  try {
    await chrome.storage.local.set({ speed: settings });
    show(settings);
    message.className = "";
    message.textContent = "Kaydedildi.";
  } catch {
    message.className = "error";
    message.textContent = "Ayarlar kaydedilemedi.";
  }
});
void loadSpeedSettings().then(show);
