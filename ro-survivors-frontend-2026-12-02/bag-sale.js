export function createBagSale({price, stash, equipped, character, confirmSale, label, describe, online, sell, refresh, coin}) {
  const bar = document.getElementById("bag-sale");
  const detail = document.getElementById("cp-inv-detail");
  bar.innerHTML = `
    <button type="button" class="inv-chip" aria-pressed="false">出售模式</button>
    <span aria-live="polite"></span>
    <button type="button" class="ro-btn small primary" hidden>確認出售</button>`;
  const [mode, status, submit] = bar.children;
  const selected = new Map();
  let active = false, busy = false, scope, cells = [], items = new Map(), worn = new Map();
  const total = rows => rows.reduce((sum, item) => sum + price(item), 0);
  const points = value => value.toLocaleString("zh-TW") + " 卡普拉點數";
  const allowed = item => item && !item.safe && !worn.has(item.uid) && (!item.owner || item.owner === character);
  const row = item => `<div>${label(item)} · T${item.tier ?? 1} · +${item.refine || 0}　${points(price(item))}</div>`;

  function render(note = "") {
    const rows = [...selected.values()];
    mode.textContent = active ? "取消出售" : "出售模式";
    mode.setAttribute("aria-pressed", String(active));
    mode.disabled = busy;
    submit.hidden = !active;
    submit.disabled = busy || !rows.length;
    status.textContent = note || (active ? rows.length ? `已選 ${rows.length} 件 · ${points(total(rows))}` : "點選裝備，可複選" : "");
    if (active) {
      const recent = rows.slice().reverse();
      detail.innerHTML = `<div class="box-title">勾選裝備 · ${rows.length} 件</div>
        <div class="muted">穿戴中或受保護的裝備不能出售。切換篩選或排序會清空勾選。</div>
        <div class="bag-inspect">${recent.map(item => `<article>
          ${describe(item)}
          ${item.jewels?.some(Boolean) ? '<div class="warn-note">出售時寶石會消失</div>' : ""}
          <footer><strong>${points(price(item))}</strong>
          <button type="button" class="inv-chip" ${busy ? "disabled" : ""}>取消勾選</button></footer>
        </article>`).join("")}</div>`;
      detail.querySelectorAll(".bag-inspect button").forEach((button, index) => {
        button.onclick = () => {
          if (busy) return;
          const offset = button.closest(".bag-inspect").scrollTop;
          selected.delete(recent[index].uid);
          render();
          detail.querySelector(".bag-inspect").scrollTop = offset;
        };
      });
      detail.scrollTop = 0;
    }
    for (const cell of cells) {
      const item = items.get(cell.dataset.uid);
      cell.classList.toggle("bag-picked", active && selected.has(cell.dataset.uid));
      cell.classList.toggle("bag-blocked", active && !allowed(item));
      if (active) {
        cell.setAttribute("role", "checkbox");
        cell.setAttribute("aria-checked", String(selected.has(cell.dataset.uid)));
        cell.setAttribute("aria-disabled", String(!allowed(item)));
      }
    }
  }
  function reset() {
    if (!active) return false;
    active = false;
    selected.clear();
    render();
    return true;
  }
  mode.onclick = () => {
    if (busy) return;
    if (active) { reset(); refresh(); return; }
    active = true;
    worn = equipped();
    render();
  };
  submit.onclick = () => {
    if (!active || busy || !selected.size) return;
    const rows = [...selected.values()], ids = new Set(selected.keys());
    const signature = list => JSON.stringify(list.map(item => [item.uid, item]));
    const snapshot = signature(rows), amount = total(rows), remote = online();
    const gems = rows.filter(item => item.jewels?.some(Boolean)).length;
    const rare = rows.filter(item => item.quality >= 3).length;
    confirmSale("出售裝備", `確定出售 <b>${rows.length} 件</b>裝備，獲得 <b>${points(amount)}</b>？` +
      `<div class="bag-review">${rows.map(row).join("")}</div>` +
      (rare ? `<div class="warn-note">包含 ${rare} 件史詩或更高品質裝備。</div>` : "") +
      (gems ? `<div class="warn-note">${gems} 件裝備上的寶石將消失。</div>` : "") +
      "已插入的卡片會退回。出售後無法復原。", "確認出售", async () => {
        if (!active || busy || snapshot !== signature([...selected.values()])) return;
        const stock = stash().inventory.filter(item => ids.has(item.uid));
        const current = new Map(stock.map(item => [item.uid, item]));
        worn = equipped();
        if (remote !== online() || stock.length !== ids.size || current.size !== ids.size ||
            !stock.every(allowed) || snapshot !== signature([...ids].map(id => current.get(id))) || total(stock) !== amount) {
          reset();
          refresh();
          render("裝備已變動，請重新勾選。");
          return;
        }
        busy = true;
        render("出售中…");
        let message;
        try {
          const gain = await sell(ids);
          message = `已出售 ${ids.size} 件 · +${points(gain)}`;
          coin();
        } catch (error) {
          message = "請核對背包與點數。" + error.message;
        } finally {
          busy = false;
          if (bar.contains(mode)) {
            reset();
            refresh();
            render(message);
          }
        }
      });
  };
  return {
    active: () => active, reset,
    prepare(next, materials) {
      if (materials) reset();
      if (scope !== next) selected.clear();
      scope = next;
      bar.hidden = materials;
    },
    bind(nodes, inventory) {
      cells = nodes;
      if (active) worn = equipped();
      items = new Map(inventory.map(item => [item.uid, item]));
      render();
    },
    toggle(cell) {
      if (!active) return false;
      if (busy) return true;
      const id = cell.dataset.uid, item = items.get(id);
      if (!allowed(item)) render("已穿戴或受保護，無法出售");
      else {
        if (selected.has(id)) selected.delete(id);
        else selected.set(id, item);
        render();
      }
      return true;
    },
  };
}
