'use client';

import { useEffect } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

const TEXT_INPUT_TYPES = new Set([
  'text',
  'number',
  'search',
  'email',
  'tel',
  'url',
  'password',
  'date',
  'datetime-local',
  'month',
  'week',
  'time',
]);

function isVisible(el: HTMLElement | null): el is HTMLElement {
  if (!el || !el.isConnected) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.pointerEvents === 'none') {
    return false;
  }
  return el.getClientRects().length > 0;
}

function isTextLikeInput(el: EventTarget | null): el is HTMLInputElement | HTMLTextAreaElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement) {
    return TEXT_INPUT_TYPES.has((el.type || 'text').toLowerCase());
  }
  return false;
}

function isQuickSearchOrInlineAdd(el: HTMLInputElement): boolean {
  if (el.hasAttribute('data-nav-field')) return false;
  if ((el.type || '').toLowerCase() === 'search') return true;
  const ph = (el.placeholder || '').trim();
  return /^(search|quick search|filter|type\s|select|choose|find|new\s|add\s)/i.test(ph);
}

function getFocusableIn(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    el => isVisible(el) && !el.hasAttribute('disabled') && el.getAttribute('aria-disabled') !== 'true'
  );
}

function getTopOpenModal(): HTMLElement | null {
  const candidates = Array.from(
    document.querySelectorAll<HTMLElement>('[role="dialog"], [aria-modal="true"], div.fixed.inset-0')
  ).filter(el => {
    if (!isVisible(el)) return false;
    if (el.closest('.sidebar-root')) return false;
    // Ignore empty backdrop overlays (e.g. dropdown click-outside div)
    if (el.getAttribute('role') === 'dialog' || el.getAttribute('aria-modal') === 'true') {
      return true;
    }
    return getFocusableIn(el).length > 0;
  });

  if (!candidates.length) return null;

  candidates.sort((a, b) => {
    const za = parseInt(window.getComputedStyle(a).zIndex || '0', 10) || 0;
    const zb = parseInt(window.getComputedStyle(b).zIndex || '0', 10) || 0;
    return za - zb;
  });

  return candidates[candidates.length - 1];
}

function closeTopModal(modal: HTMLElement): boolean {
  const closeBtn =
    modal.querySelector<HTMLButtonElement>('button[data-modal-close]') ||
    modal.querySelector<HTMLButtonElement>('button[aria-label*="close" i]') ||
    modal.querySelector<HTMLButtonElement>('button[title*="close" i]') ||
    Array.from(modal.querySelectorAll<HTMLButtonElement>('button')).find(btn => {
      if (!isVisible(btn)) return false;
      const txt = (btn.textContent || '').trim().toLowerCase();
      if (txt === 'cancel' || txt === 'close' || txt === '×' || txt === '✕') return true;
      // Top-right X icon button (no text, contains an SVG)
      if (!txt && btn.querySelector('svg')) {
        const rect = btn.getBoundingClientRect();
        const modalRect = modal.getBoundingClientRect();
        return rect.top - modalRect.top < 160;
      }
      return false;
    });

  if (closeBtn) {
    closeBtn.click();
    return true;
  }

  // Fallback: click backdrop if it's a fixed inset-0 overlay
  if (modal.classList.contains('fixed') && modal.classList.contains('inset-0')) {
    modal.click();
    return true;
  }
  return false;
}

function findOpenSiblingDropdown(input: HTMLInputElement): { container: HTMLElement; items: HTMLElement[] } | null {
  let parent = input.parentElement;
  for (let depth = 0; depth < 4 && parent; depth++, parent = parent.parentElement) {
    if (parent.classList.contains('relative') || depth <= 1) {
      const dd = Array.from(
        parent.querySelectorAll<HTMLElement>('div.absolute, div.fixed, [role="listbox"], [role="menu"]')
      ).find(el => {
        if (!isVisible(el)) return false;
        const rect = el.getBoundingClientRect();
        return rect.height > 20 && rect.width > 60;
      });
      if (dd) {
        const items = Array.from(
          dd.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [role="option"], [role="menuitem"], div[class*="cursor-pointer"], li[class*="cursor-pointer"]'
          )
        ).filter(isVisible);
        if (items.length > 0) {
          return { container: dd, items };
        }
      }
    }
  }
  return null;
}

function setNativeSelectValue(select: HTMLSelectElement, nextValue: string) {
  const nativeSetter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
  if (nativeSetter) {
    nativeSetter.call(select, nextValue);
  } else {
    select.value = nextValue;
  }
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

function clearDropdownHighlight(container: HTMLElement) {
  container.querySelectorAll('[data-kbd-dd-active="true"]').forEach(el => {
    el.removeAttribute('data-kbd-dd-active');
  });
}

function findPrimarySaveButton(scope: HTMLElement): HTMLButtonElement | null {
  const buttons = Array.from(scope.querySelectorAll<HTMLButtonElement>('button:not([disabled])')).filter(isVisible);
  return (
    buttons.find(b => b.type === 'submit') ||
    buttons.find(b => /^(save|update|create|record|submit|confirm|apply|transfer)\b/i.test((b.textContent || '').trim())) ||
    null
  );
}

function enhanceClickableElements() {
  // 1. Clickable non-native elements (tabs, cards, clickable rows, custom options)
  const clickableSelectors = [
    'tr[class*="cursor-pointer"]',
    'div[class*="cursor-pointer"]',
    'span[class*="cursor-pointer"]',
    'li[class*="cursor-pointer"]',
    '[role="tab"]',
    '[role="button"]',
    '[role="menuitem"]',
    '[role="option"]',
  ].join(',');

  document.querySelectorAll<HTMLElement>(clickableSelectors).forEach(el => {
    if (el.hasAttribute('tabindex')) return;
    if (el.closest('.sidebar-root')) return;
    if (el.closest('[data-calc-root]')) return;
    // Skip modal backdrops
    if (el.classList.contains('fixed') && el.classList.contains('inset-0')) return;
    // Skip labels or wrappers that already contain native focusable inputs/buttons (except table rows)
    if (el.tagName !== 'TR' && el.querySelector('input, select, textarea, button, a[href]')) return;
    if (!isVisible(el)) return;
    el.setAttribute('tabindex', '0');
    el.setAttribute('data-kbd-enhanced', '1');
  });

  // 2. Display table rows (tables without inline form inputs inside cells)
  document.querySelectorAll<HTMLTableSectionElement>('tbody').forEach(tbody => {
    if (!isVisible(tbody)) return;
    if (tbody.closest('[data-nav-table]') || tbody.querySelector('[data-nav-row]')) return;
    const rows = Array.from(tbody.querySelectorAll<HTMLTableRowElement>(':scope > tr'));
    if (rows.length === 0) return;
    // If rows contain inputs/selects/textareas, treat as editable grid (cells are already focusable)
    const hasFormControls = rows.some(r => r.querySelector('input, select, textarea'));
    if (hasFormControls) return;

    rows.forEach(tr => {
      if (!isVisible(tr)) return;
      if (!tr.hasAttribute('tabindex')) {
        tr.setAttribute('tabindex', '0');
      }
      tr.setAttribute('data-kbd-row', '1');
    });
  });
}

function getHorizontalTabGroup(el: HTMLElement): HTMLElement[] | null {
  const isTabLike =
    el instanceof HTMLButtonElement ||
    el.getAttribute('role') === 'tab' ||
    el.hasAttribute('data-kbd-enhanced');
  if (!isTabLike) return null;
  const parent = el.parentElement;
  if (!parent) return null;
  const style = window.getComputedStyle(parent);
  if (style.display !== 'flex' || style.flexDirection.startsWith('column')) return null;
  if (parent.querySelector('input, select, textarea')) return null;

  const items = Array.from(parent.children).filter(
    (c): c is HTMLElement =>
      c instanceof HTMLElement &&
      isVisible(c) &&
      (c.tagName === 'BUTTON' ||
        c.getAttribute('role') === 'tab' ||
        c.hasAttribute('data-kbd-enhanced')) &&
      !c.hasAttribute('disabled')
  );
  if (items.length < 2 || items.length > 10 || !items.includes(el)) return null;
  return items;
}

function getVerticalListItems(el: HTMLElement): HTMLElement[] | null {
  if (el.closest('table')) return null;
  // Check explicit menu/listbox or scrollable vertical list of buttons/links (e.g. BOM FG list, Accounts list)
  const listContainer = el.closest<HTMLElement>('[role="menu"], [role="listbox"], .overflow-y-auto');
  if (!listContainer || listContainer.closest('.sidebar-root')) return null;
  if (listContainer.querySelector('input:not([type="hidden"]), select, textarea')) {
    // Only navigate if the inputs aren't siblings inside the same item list (e.g. search bar is in a header div above .overflow-y-auto)
    if (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') return null;
  }

  const items = Array.from(
    listContainer.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], [role="menuitem"], [role="option"]')
  ).filter(item => isVisible(item) && item.closest('.overflow-y-auto, [role="menu"], [role="listbox"]') === listContainer);

  if (items.length < 2 || !items.includes(el)) return null;
  // Verify items are stacked vertically (each subsequent item has top >= previous top)
  const firstRect = items[0].getBoundingClientRect();
  const secondRect = items[1].getBoundingClientRect();
  if (secondRect.top <= firstRect.top + 4) return null;
  return items;
}

function getCardGridItems(el: HTMLElement): HTMLElement[] | null {
  if (el.closest('table') || el.closest('[role="dialog"]')) return null;
  const grid = el.parentElement;
  if (!grid) return null;
  const style = window.getComputedStyle(grid);
  if (style.display !== 'grid') return null;
  const items = Array.from(grid.children).filter(
    (c): c is HTMLElement =>
      c instanceof HTMLElement &&
      isVisible(c) &&
      (c.tagName === 'A' || c.tagName === 'BUTTON' || c.hasAttribute('tabindex'))
  );
  if (items.length < 2 || !items.includes(el)) return null;
  return items;
}

function moveGridFocus(el: HTMLElement, key: string): boolean {
  const td = el.closest('td, th');
  const tr = td?.closest('tr');
  const table = tr?.closest('table');
  if (!td || !tr || !table) return false;

  const allRows = Array.from(table.querySelectorAll<HTMLTableRowElement>('tbody > tr')).filter(isVisible);
  const rowIdx = allRows.indexOf(tr);
  if (rowIdx < 0) return false;

  const cells = Array.from(tr.children);
  const colIdx = cells.indexOf(td);

  if (key === 'ArrowUp' || key === 'ArrowDown') {
    const nextRowIdx = key === 'ArrowDown' ? rowIdx + 1 : rowIdx - 1;
    if (nextRowIdx < 0 || nextRowIdx >= allRows.length) return false;
    const targetCell = allRows[nextRowIdx].children[colIdx] as HTMLElement | undefined;
    if (!targetCell) return false;
    const focusables = getFocusableIn(targetCell);
    if (focusables.length > 0) {
      focusables[0].focus();
      if (focusables[0] instanceof HTMLInputElement) focusables[0].select();
      return true;
    }
    return false;
  }

  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const rowFocusables = getFocusableIn(tr);
    const curIdx = rowFocusables.indexOf(el);
    if (curIdx < 0) return false;
    const nextIdx = key === 'ArrowRight' ? curIdx + 1 : curIdx - 1;
    if (nextIdx >= 0 && nextIdx < rowFocusables.length) {
      rowFocusables[nextIdx].focus();
      if (rowFocusables[nextIdx] instanceof HTMLInputElement) rowFocusables[nextIdx].select();
      return true;
    }
  }
  return false;
}

const NUMERIC_INPUT_MODES = new Set(['decimal', 'numeric']);

function isNumericQuantityInput(el: EventTarget | null): el is HTMLInputElement {
  if (!(el instanceof HTMLInputElement)) return false;
  if (el.readOnly || el.disabled) return false;
  if (el.hasAttribute('data-preserve-leading-zero')) return false;
  const type = (el.type || 'text').toLowerCase();
  if (type === 'number') return true;
  const inputMode = (el.getAttribute('inputmode') || '').toLowerCase();
  return type === 'text' && NUMERIC_INPUT_MODES.has(inputMode);
}

/** Strips leading zeros before digits (e.g. "0524" -> "524", "00" -> "0") while keeping "0" and "0.x". */
function stripLeadingZeros(raw: string): string {
  return raw.replace(/^(-?)0+(?=\d)/, '$1');
}

function setNativeInputValue(input: HTMLInputElement, nextValue: string) {
  const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  if (nativeSetter) {
    nativeSetter.call(input, nextValue);
  } else {
    input.value = nextValue;
  }
}

export default function GlobalKeyboardManager() {
  useEffect(() => {
    let pointerDownTarget: EventTarget | null = null;
    let pendingSelectOnMouseUp: HTMLInputElement | null = null;

    const handleMouseDownCapture = (e: MouseEvent) => {
      pointerDownTarget = e.target;
    };

    const handleFocusInCapture = (e: FocusEvent) => {
      const target = e.target;
      if (isNumericQuantityInput(target) && target.value === '0') {
        try {
          target.select();
        } catch {}
        if (pointerDownTarget === target) {
          pendingSelectOnMouseUp = target;
        }
      } else {
        pendingSelectOnMouseUp = null;
      }
      pointerDownTarget = null;
    };

    const handleMouseUpCapture = (e: MouseEvent) => {
      if (!pendingSelectOnMouseUp) return;
      const targetEl = pendingSelectOnMouseUp;
      pendingSelectOnMouseUp = null;
      if (
        e.target === targetEl &&
        document.activeElement === targetEl &&
        targetEl.value === '0'
      ) {
        e.preventDefault();
        try {
          targetEl.select();
        } catch {}
      }
    };

    const handleNumericKeyDownCapture = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!/^\d$/.test(e.key)) return;
      const target = e.target;
      if (!isNumericQuantityInput(target)) return;
      // When field currently holds "0", replace it cleanly whether user types 0 or 1-9
      if (target.value === '0') {
        try {
          target.select();
        } catch {}
      }
    };

    const handleNumericInputCapture = (e: Event) => {
      const target = e.target;
      if (!isNumericQuantityInput(target)) return;
      const raw = target.value;
      if (!raw) return;
      const cleaned = stripLeadingZeros(raw);
      if (cleaned !== raw) {
        const isText = (target.type || 'text').toLowerCase() !== 'number';
        const selStart = isText ? target.selectionStart : null;
        const removed = raw.length - cleaned.length;
        setNativeInputValue(target, cleaned);
        if (isText && selStart !== null) {
          const minPos = cleaned.startsWith('-') ? 1 : 0;
          const nextPos = Math.max(minPos, selStart - removed);
          try {
            target.setSelectionRange(nextPos, nextPos);
          } catch {}
        }
      }
    };

    document.addEventListener('mousedown', handleMouseDownCapture, true);
    document.addEventListener('focusin', handleFocusInCapture, true);
    document.addEventListener('mouseup', handleMouseUpCapture, true);
    document.addEventListener('keydown', handleNumericKeyDownCapture, true);
    document.addEventListener('input', handleNumericInputCapture, true);

    return () => {
      document.removeEventListener('mousedown', handleMouseDownCapture, true);
      document.removeEventListener('focusin', handleFocusInCapture, true);
      document.removeEventListener('mouseup', handleMouseUpCapture, true);
      document.removeEventListener('keydown', handleNumericKeyDownCapture, true);
      document.removeEventListener('input', handleNumericInputCapture, true);
    };
  }, []);

  useEffect(() => {
    let lastAutoFocusedModal: HTMLElement | null = null;
    let enhanceTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleEnhance = () => {
      if (enhanceTimer) clearTimeout(enhanceTimer);
      enhanceTimer = setTimeout(() => {
        enhanceClickableElements();
        // Auto-focus newly opened modal if focus is outside it
        const topModal = getTopOpenModal();
        if (topModal && topModal !== lastAutoFocusedModal) {
          lastAutoFocusedModal = topModal;
          const active = document.activeElement as HTMLElement | null;
          if (!active || (!topModal.contains(active) && !active.closest('[data-select-search-popover="1"]'))) {
            const focusables = getFocusableIn(topModal);
            const preferred =
              focusables.find(el => el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') ||
              focusables[0];
            if (preferred) {
              setTimeout(() => preferred.focus(), 40);
            }
          }
        } else if (!topModal) {
          lastAutoFocusedModal = null;
        }
      }, 60);
    };

    scheduleEnhance();
    const observer = new MutationObserver(scheduleEnhance);
    observer.observe(document.body, { childList: true, subtree: true });

    let selectSearchBuffer = '';
    let selectSearchTimer: ReturnType<typeof setTimeout> | null = null;
    let selectSearchBadgeEl: HTMLDivElement | null = null;

    let activePopoverEl: HTMLDivElement | null = null;
    let activePopoverSelect: HTMLSelectElement | null = null;

    const closeSelectPopover = (restoreFocus: boolean) => {
      if (activePopoverEl) {
        activePopoverEl.remove();
        activePopoverEl = null;
      }
      const sel = activePopoverSelect;
      activePopoverSelect = null;
      if (restoreFocus && sel && sel.isConnected) {
        try {
          sel.focus();
        } catch {}
      }
    };

    const isSearchableSelect = (sel: HTMLSelectElement): boolean => {
      if (sel.disabled || sel.multiple || sel.hasAttribute('data-native-select')) return false;
      if (sel.hasAttribute('data-searchable-select')) return true;
      const enabledOpts = Array.from(sel.options).filter((o) => !o.disabled);
      return enabledOpts.length >= 6;
    };

    const openSelectPopover = (select: HTMLSelectElement, initialQuery = '') => {
      closeSelectPopover(false);
      clearSelectSearchHud();

      const allOpts = Array.from(select.options)
        .filter((o) => !o.disabled)
        .map((o) => ({
          value: o.value,
          label: (o.text || o.label || o.value).trim(),
        }));

      const maxLabelChars = allOpts.reduce((mx, o) => Math.max(mx, o.label.length), 0);
      const rect = select.getBoundingClientRect();
      const contentWidth = Math.min(580, Math.max(260, Math.round(maxLabelChars * 7.2 + 40)));
      const desiredWidth = Math.max(rect.width, contentWidth);
      const maxViewportWidth = Math.max(240, window.innerWidth - 16);
      const finalWidth = Math.min(desiredWidth, maxViewportWidth);
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - finalWidth - 8));
      const spaceBelow = window.innerHeight - rect.bottom - 8;
      const spaceAbove = rect.top - 8;
      const openAbove = spaceBelow < 220 && spaceAbove > spaceBelow;

      const popover = document.createElement('div');
      popover.setAttribute('data-select-search-popover', '1');
      popover.style.cssText = [
        'position:fixed',
        'z-index:99999',
        `left:${left}px`,
        `width:${finalWidth}px`,
        openAbove ? `bottom:${window.innerHeight - rect.top + 4}px` : `top:${rect.bottom + 4}px`,
        'background:#ffffff',
        'border:1px solid #cbd5e1',
        'border-radius:10px',
        'box-shadow:0 16px 40px rgba(15,23,42,0.22)',
        'overflow:hidden',
        'font-family:inherit',
      ].join(';');

      const searchWrap = document.createElement('div');
      searchWrap.style.cssText =
        'padding:8px;background:#f8fafc;border-bottom:1px solid #e2e8f0;';

      const searchInput = document.createElement('input');
      searchInput.type = 'text';
      searchInput.value = initialQuery;
      searchInput.placeholder = 'Type to search...';
      searchInput.setAttribute('autocomplete', 'off');
      searchInput.style.cssText =
        'width:100%;padding:6px 10px;font-size:12.5px;color:#0f172a;background:#ffffff;border:1px solid #cbd5e1;border-radius:6px;outline:none;box-sizing:border-box;';
      searchWrap.appendChild(searchInput);

      const listEl = document.createElement('div');
      listEl.style.cssText = 'max-height:260px;overflow-y:auto;padding:4px 0;background:#ffffff;';

      popover.appendChild(searchWrap);
      popover.appendChild(listEl);
      document.body.appendChild(popover);

      activePopoverEl = popover;
      activePopoverSelect = select;

      let filteredOpts = allOpts;
      let highlightIdx = -1;

      const renderList = () => {
        const q = searchInput.value.trim().toLowerCase();
        const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
        filteredOpts = tokens.length
          ? allOpts.filter((o) => {
              const lbl = o.label.toLowerCase();
              return tokens.every((t) => lbl.includes(t));
            })
          : allOpts;

        if (filteredOpts.length === 0) {
          highlightIdx = -1;
        } else if (q.length > 0) {
          if (highlightIdx < 0 || highlightIdx >= filteredOpts.length) highlightIdx = 0;
        } else {
          const curIdx = filteredOpts.findIndex((o) => o.value === select.value);
          highlightIdx = highlightIdx >= 0 && highlightIdx < filteredOpts.length ? highlightIdx : curIdx;
        }

        listEl.innerHTML = '';
        if (filteredOpts.length === 0) {
          const empty = document.createElement('div');
          empty.textContent = 'No matching options';
          empty.style.cssText = 'padding:10px 12px;font-size:12px;color:#64748b;text-align:center;';
          listEl.appendChild(empty);
          return;
        }

        filteredOpts.forEach((opt, idx) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.textContent = opt.label || '—';
          const isSelected = opt.value === select.value;
          const isHighlighted = idx === highlightIdx;
          btn.style.cssText = [
            'display:block',
            'width:100%',
            'text-align:left',
            'padding:7px 12px',
            'font-size:12.5px',
            'border:none',
            'cursor:pointer',
            'white-space:normal',
            'word-break:break-word',
            'line-height:1.35',
            isHighlighted
              ? 'background:#dbeafe;color:#1e3a8a;font-weight:600;'
              : isSelected
              ? 'background:#ecfdf5;color:#065f46;font-weight:600;'
              : 'background:#ffffff;color:#0f172a;font-weight:400;',
          ].join(';');
          if (isHighlighted) {
            btn.setAttribute('data-sp-active', '1');
          }
          btn.addEventListener('mouseenter', () => {
            if (highlightIdx !== idx) {
              highlightIdx = idx;
              renderList();
            }
          });
          btn.addEventListener('mousedown', (ev) => {
            ev.preventDefault();
          });
          btn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            setNativeSelectValue(select, opt.value);
            closeSelectPopover(true);
          });
          listEl.appendChild(btn);
        });

        const activeBtn = listEl.querySelector<HTMLElement>('[data-sp-active="1"]');
        activeBtn?.scrollIntoView({ block: 'nearest' });
      };

      renderList();

      searchInput.addEventListener('input', () => {
        highlightIdx = 0;
        renderList();
      });

      searchInput.addEventListener('keydown', (ev) => {
        if (ev.key === 'ArrowDown') {
          ev.preventDefault();
          ev.stopPropagation();
          if (filteredOpts.length > 0) {
            highlightIdx = highlightIdx < 0 ? 0 : Math.min(highlightIdx + 1, filteredOpts.length - 1);
            renderList();
          }
          return;
        }
        if (ev.key === 'ArrowUp') {
          ev.preventDefault();
          ev.stopPropagation();
          if (filteredOpts.length > 0) {
            highlightIdx = highlightIdx <= 0 ? 0 : highlightIdx - 1;
            renderList();
          }
          return;
        }
        if (ev.key === 'Enter') {
          ev.preventDefault();
          ev.stopPropagation();
          const chosen = filteredOpts[highlightIdx >= 0 ? highlightIdx : 0];
          if (chosen) {
            setNativeSelectValue(select, chosen.value);
          }
          closeSelectPopover(true);
          return;
        }
        if (ev.key === 'Escape') {
          ev.preventDefault();
          ev.stopPropagation();
          closeSelectPopover(true);
          return;
        }
        if (ev.key === 'Tab') {
          closeSelectPopover(true);
        }
      });

      requestAnimationFrame(() => {
        searchInput.focus();
        const len = searchInput.value.length;
        try {
          searchInput.setSelectionRange(len, len);
        } catch {}
      });
    };

    const handlePopoverMouseDownCapture = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;

      if (activePopoverEl) {
        if (activePopoverEl.contains(target)) return;
        if (target === activePopoverSelect) {
          e.preventDefault();
          closeSelectPopover(true);
          return;
        }
        closeSelectPopover(false);
      }

      if (target instanceof HTMLSelectElement && e.button === 0 && isSearchableSelect(target)) {
        e.preventDefault();
        try {
          target.focus();
        } catch {}
        openSelectPopover(target, '');
      }
    };

    const handlePopoverScrollOrResize = (e: Event) => {
      if (!activePopoverEl) return;
      const target = e.target as Node | null;
      if (target && activePopoverEl.contains(target)) return;
      closeSelectPopover(false);
    };

    const clearSelectSearchHud = () => {
      selectSearchBuffer = '';
      if (selectSearchTimer) {
        clearTimeout(selectSearchTimer);
        selectSearchTimer = null;
      }
      if (selectSearchBadgeEl) {
        selectSearchBadgeEl.remove();
        selectSearchBadgeEl = null;
      }
    };

    const showSelectSearchHud = (select: HTMLSelectElement, query: string, matchedText: string, matchCount: number) => {
      if (!selectSearchBadgeEl) {
        selectSearchBadgeEl = document.createElement('div');
        selectSearchBadgeEl.style.cssText =
          'position:fixed;z-index:9999;padding:4px 10px;border-radius:8px;background:#0f172a;color:#fff;font-size:11px;font-weight:600;box-shadow:0 6px 20px rgba(15,23,42,.25);pointer-events:none;max-width:280px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
        document.body.appendChild(selectSearchBadgeEl);
      }
      const rect = select.getBoundingClientRect();
      selectSearchBadgeEl.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - 290))}px`;
      selectSearchBadgeEl.style.top = `${Math.min(rect.bottom + 4, window.innerHeight - 32)}px`;
      selectSearchBadgeEl.textContent =
        matchCount > 0 ? `Search "${query}": ${matchedText} (${matchCount})` : `Search "${query}": No match`;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;

      const target = e.target as HTMLElement | null;
      if (!target) return;

      if (activePopoverEl && target.closest('[data-select-search-popover="1"]')) {
        return;
      }

      // Global searchable dropdown popover / quick substring search on ANY <select>
      if (
        target instanceof HTMLSelectElement &&
        !target.disabled &&
        !e.ctrlKey &&
        !e.metaKey
      ) {
        if (isSearchableSelect(target)) {
          if (e.altKey && e.key === 'ArrowDown') {
            e.preventDefault();
            openSelectPopover(target, '');
            return;
          }
          if (!e.altKey && (e.key === ' ' || e.key === 'F4')) {
            e.preventDefault();
            openSelectPopover(target, '');
            return;
          }
          if (!e.altKey && e.key.length === 1 && /^[\w.\-/&()+']$/.test(e.key)) {
            e.preventDefault();
            openSelectPopover(target, e.key);
            return;
          }
        }
        if (!e.altKey) {
          if (e.key === 'Backspace' && selectSearchBuffer.length > 0) {
            e.preventDefault();
            selectSearchBuffer = selectSearchBuffer.slice(0, -1);
            if (!selectSearchBuffer) {
              clearSelectSearchHud();
              return;
            }
          } else if (e.key.length === 1 && /^[\w\s.\-/&()+']$/.test(e.key)) {
            e.preventDefault();
            selectSearchBuffer += e.key.toLowerCase();
          } else if (e.key === 'Escape') {
            clearSelectSearchHud();
            return;
          } else {
            selectSearchBuffer = '';
          }

          if (selectSearchBuffer) {
            const opts = Array.from(target.options).filter((o) => !o.disabled);
            const q = selectSearchBuffer.trim();
            const prefixMatches = opts.filter((o) => o.text.trim().toLowerCase().startsWith(q));
            const subMatches = opts.filter((o) => o.text.toLowerCase().includes(q));
            const matches = prefixMatches.length > 0 ? prefixMatches : subMatches;
            const best = matches[0];
            if (best) {
              setNativeSelectValue(target, best.value);
              showSelectSearchHud(target, q, best.text.trim(), matches.length);
            } else {
              showSelectSearchHud(target, q, '', 0);
            }
            if (selectSearchTimer) clearTimeout(selectSearchTimer);
            selectSearchTimer = setTimeout(clearSelectSearchHud, 1500);
            return;
          }
        }
      } else if (!(target instanceof HTMLSelectElement)) {
        clearSelectSearchHud();
      }

      // Ignore sidebar (managed by Sidebar.tsx) and floating calculator
      const inSidebar = Boolean(target.closest('.sidebar-root'));
      if (target.closest('[data-calc-root]')) return;

      // 1. Global Ctrl+S → click primary Save/Submit button
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        const scope = getTopOpenModal() || document.querySelector<HTMLElement>('main') || document.body;
        const saveBtn = findPrimarySaveButton(scope);
        saveBtn?.click();
        return;
      }

      // 2. Global Ctrl+K or "/" (outside inputs) → focus page search input
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !isTextLikeInput(target))) {
        const scope = getTopOpenModal() || document.querySelector<HTMLElement>('main') || document.body;
        const searchInput = Array.from(
          scope.querySelectorAll<HTMLInputElement>('input[type="search"], input[placeholder*="search" i]')
        ).find(isVisible);
        if (searchInput) {
          e.preventDefault();
          searchInput.focus();
          searchInput.select();
          return;
        }
      }

      // 3. Modal focus trap + Escape
      const topModal = getTopOpenModal();
      if (topModal) {
        if (e.key === 'Tab') {
          const items = getFocusableIn(topModal);
          if (items.length > 0) {
            const first = items[0];
            const last = items[items.length - 1];
            if (!topModal.contains(target)) {
              e.preventDefault();
              first.focus();
              return;
            }
            if (e.shiftKey && target === first) {
              e.preventDefault();
              last.focus();
              return;
            }
            if (!e.shiftKey && target === last) {
              e.preventDefault();
              first.focus();
              return;
            }
          }
        }
        if (e.key === 'Escape') {
          // If an input has an open sibling dropdown, close that first
          if (target instanceof HTMLInputElement) {
            const dd = findOpenSiblingDropdown(target);
            if (dd) {
              e.preventDefault();
              clearDropdownHighlight(dd.container);
              document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
              return;
            }
          }
          e.preventDefault();
          closeTopModal(topModal);
          return;
        }
      }

      if (inSidebar) return;

      // 4. Generic autocomplete & list-search keyboard navigation on focused <input>
      if (target instanceof HTMLInputElement && isTextLikeInput(target)) {
        const dd = findOpenSiblingDropdown(target);
        if (dd) {
          const currentIdx = dd.items.findIndex(item => item.getAttribute('data-kbd-dd-active') === 'true');
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            clearDropdownHighlight(dd.container);
            const nextIdx = currentIdx < 0 ? 0 : Math.min(currentIdx + 1, dd.items.length - 1);
            dd.items[nextIdx].setAttribute('data-kbd-dd-active', 'true');
            dd.items[nextIdx].scrollIntoView({ block: 'nearest' });
            return;
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            clearDropdownHighlight(dd.container);
            const prevIdx = currentIdx <= 0 ? dd.items.length - 1 : currentIdx - 1;
            dd.items[prevIdx].setAttribute('data-kbd-dd-active', 'true');
            dd.items[prevIdx].scrollIntoView({ block: 'nearest' });
            return;
          }
          if (e.key === 'Enter') {
            if (currentIdx >= 0) {
              e.preventDefault();
              clearDropdownHighlight(dd.container);
              dd.items[currentIdx].click();
              return;
            }
            if (target.value.trim().length > 0 && dd.items.length > 0) {
              e.preventDefault();
              clearDropdownHighlight(dd.container);
              dd.items[0].click();
              return;
            }
          }
          if (e.key === 'Escape') {
            e.preventDefault();
            clearDropdownHighlight(dd.container);
            document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
            return;
          }
        } else if (e.key === 'ArrowDown') {
          // If input sits inside a combobox with a chevron toggle, open the dropdown cleanly
          const rel = target.closest('.relative');
          const toggleBtn = rel
            ? Array.from(rel.querySelectorAll<HTMLButtonElement>('button:not([disabled])')).find(
                (btn) => isVisible(btn) && Boolean(btn.querySelector('svg.lucide-chevron-down, svg.lucide-chevrons-up-down'))
              )
            : null;
          if (toggleBtn) {
            e.preventDefault();
            toggleBtn.click();
            requestAnimationFrame(() => {
              const opened = findOpenSiblingDropdown(target);
              if (opened && opened.items.length > 0) {
                clearDropdownHighlight(opened.container);
                opened.items[0].setAttribute('data-kbd-dd-active', 'true');
                opened.items[0].scrollIntoView({ block: 'nearest' });
              }
            });
            return;
          }
          if (isQuickSearchOrInlineAdd(target)) {
            // Jump straight into first visible table row or result card after filtering via search box
            const scope = getTopOpenModal() || document.querySelector<HTMLElement>('main') || document.body;
            const firstRow = Array.from(
              scope.querySelectorAll<HTMLElement>('tbody tr[data-kbd-row], tbody tr[class*="cursor-pointer"], [data-nav-row]')
            ).find(isVisible);
            if (firstRow) {
              e.preventDefault();
              if (!firstRow.hasAttribute('tabindex')) firstRow.setAttribute('tabindex', '0');
              firstRow.focus();
              firstRow.scrollIntoView({ block: 'nearest' });
              return;
            }
          }
        }
      }

      // 5. Activate enhanced clickable non-native elements on Enter / Space
      if (
        (e.key === 'Enter' || e.key === ' ') &&
        (target.hasAttribute('data-kbd-enhanced') ||
          target.getAttribute('role') === 'tab' ||
          target.getAttribute('role') === 'button' ||
          target.getAttribute('role') === 'menuitem' ||
          target.getAttribute('role') === 'option') &&
        target.tagName !== 'BUTTON' &&
        target.tagName !== 'A' &&
        target.tagName !== 'INPUT'
      ) {
        e.preventDefault();
        target.click();
        return;
      }

      // 6. Ctrl+Enter inside any form/modal/textarea → trigger Save/Submit
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        const scope = topModal || target.closest('form') || document.querySelector<HTMLElement>('main') || document.body;
        const saveBtn = findPrimarySaveButton(scope);
        if (saveBtn) {
          e.preventDefault();
          saveBtn.click();
          return;
        }
      }

      // 7. Enter-to-next-field inside forms, modals & editable grids
      if (
        e.key === 'Enter' &&
        !e.shiftKey &&
        !e.ctrlKey &&
        !e.altKey &&
        (target instanceof HTMLInputElement || target instanceof HTMLSelectElement)
      ) {
        const type = target instanceof HTMLInputElement ? (target.type || 'text').toLowerCase() : 'select';
        if (
          !['submit', 'button', 'reset', 'file', 'image'].includes(type) &&
          !(target instanceof HTMLInputElement && isQuickSearchOrInlineAdd(target))
        ) {
          const scope =
            topModal ||
            target.closest<HTMLElement>('form, .erp-container, [data-nav-form], main') ||
            document.body;
          const fields = Array.from(
            scope.querySelectorAll<HTMLElement>(
              'input:not([disabled]):not([type="hidden"]):not([type="submit"]):not([type="button"]), select:not([disabled]), textarea:not([disabled])'
            )
          ).filter(isVisible);

          const curIdx = fields.indexOf(target);
          if (curIdx >= 0 && fields.length >= 2) {
            const form = target.closest('form');
            const isLastInFormWithSubmit =
              Boolean(form) && curIdx === fields.length - 1 && Boolean(form?.querySelector('button[type="submit"], input[type="submit"]'));

            if (!isLastInFormWithSubmit) {
              e.preventDefault();
              if (curIdx < fields.length - 1) {
                const next = fields[curIdx + 1];
                next.focus();
                if (next instanceof HTMLInputElement && TEXT_INPUT_TYPES.has((next.type || 'text').toLowerCase())) {
                  next.select();
                }
              } else {
                const saveBtn = findPrimarySaveButton(scope);
                saveBtn?.focus();
              }
              return;
            }
          }
        }
      }

      // 8. Ctrl+Arrow keys inside any table → move between grid cells
      if (
        (e.ctrlKey || e.metaKey) &&
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) &&
        target.closest('table')
      ) {
        if (moveGridFocus(target, e.key)) {
          e.preventDefault();
          return;
        }
      }

      // 9. Display table row navigation (tr[data-kbd-row] or non-input buttons inside table rows)
      const kbdRow = target.closest<HTMLTableRowElement>('tr[data-kbd-row]');
      if (kbdRow && !isTextLikeInput(target) && target.tagName !== 'SELECT') {
        const tbody = kbdRow.parentElement;
        if (tbody) {
          const rows = Array.from(tbody.querySelectorAll<HTMLTableRowElement>(':scope > tr[data-kbd-row]')).filter(isVisible);
          const rowIdx = rows.indexOf(kbdRow);
          if (rowIdx >= 0) {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              const next = rows[Math.min(rowIdx + 1, rows.length - 1)];
              next.focus();
              next.scrollIntoView({ block: 'nearest' });
              return;
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              const prev = rows[Math.max(rowIdx - 1, 0)];
              prev.focus();
              prev.scrollIntoView({ block: 'nearest' });
              return;
            }
            if (e.key === 'Home') {
              e.preventDefault();
              rows[0]?.focus();
              return;
            }
            if (e.key === 'End') {
              e.preventDefault();
              rows[rows.length - 1]?.focus();
              return;
            }
            if (e.key === 'PageDown') {
              e.preventDefault();
              rows[Math.min(rowIdx + 10, rows.length - 1)]?.focus();
              return;
            }
            if (e.key === 'PageUp') {
              e.preventDefault();
              rows[Math.max(rowIdx - 10, 0)]?.focus();
              return;
            }
            if (e.key === 'ArrowRight') {
              const rowControls = getFocusableIn(kbdRow);
              if (rowControls.length > 0) {
                e.preventDefault();
                if (target === kbdRow) {
                  rowControls[0].focus();
                } else {
                  const idx = rowControls.indexOf(target);
                  if (idx >= 0 && idx < rowControls.length - 1) rowControls[idx + 1].focus();
                }
                return;
              }
            }
            if (e.key === 'ArrowLeft') {
              const rowControls = getFocusableIn(kbdRow);
              const idx = rowControls.indexOf(target);
              if (idx > 0) {
                e.preventDefault();
                rowControls[idx - 1].focus();
                return;
              }
              if (idx === 0) {
                e.preventDefault();
                kbdRow.focus();
                return;
              }
            }
            if (e.key === 'Enter' && target === kbdRow) {
              e.preventDefault();
              if (kbdRow.className.includes('cursor-pointer')) {
                kbdRow.click();
              } else {
                const primary = getFocusableIn(kbdRow)[0];
                primary?.click();
              }
              return;
            }
          }
        }
      }

      // 10. Editable table cell vertical navigation when focused on action buttons inside <td>
      if (
        (e.key === 'ArrowUp' || e.key === 'ArrowDown') &&
        target instanceof HTMLButtonElement &&
        target.closest('td') &&
        target.closest('table') &&
        !target.closest('[data-kbd-row]')
      ) {
        if (moveGridFocus(target, e.key)) {
          e.preventDefault();
          return;
        }
      }

      // 11. Horizontal tab bars / segmented button groups
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) && !isTextLikeInput(target)) {
        const tabItems = getHorizontalTabGroup(target);
        if (tabItems) {
          e.preventDefault();
          const curIdx = tabItems.indexOf(target);
          let nextIdx = curIdx;
          if (e.key === 'ArrowRight') nextIdx = (curIdx + 1) % tabItems.length;
          else if (e.key === 'ArrowLeft') nextIdx = (curIdx - 1 + tabItems.length) % tabItems.length;
          else if (e.key === 'Home') nextIdx = 0;
          else if (e.key === 'End') nextIdx = tabItems.length - 1;
          tabItems[nextIdx]?.focus();
          return;
        }
      }

      // 12. Vertical list / menu navigation (e.g. BOM FG list, Accounts list, menus)
      if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key) && !isTextLikeInput(target)) {
        const listItems = getVerticalListItems(target);
        if (listItems) {
          e.preventDefault();
          const curIdx = listItems.indexOf(target);
          let nextIdx = curIdx;
          if (e.key === 'ArrowDown') nextIdx = (curIdx + 1) % listItems.length;
          else if (e.key === 'ArrowUp') nextIdx = (curIdx - 1 + listItems.length) % listItems.length;
          else if (e.key === 'Home') nextIdx = 0;
          else if (e.key === 'End') nextIdx = listItems.length - 1;
          listItems[nextIdx]?.focus();
          listItems[nextIdx]?.scrollIntoView({ block: 'nearest' });
          return;
        }
      }

      // 13. Spatial card grid navigation (Dashboard, Reports hub, Masters hub, Tools hub)
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) && !isTextLikeInput(target)) {
        const cards = getCardGridItems(target);
        if (cards) {
          const curIdx = cards.indexOf(target);
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            cards[Math.min(curIdx + 1, cards.length - 1)]?.focus();
            return;
          }
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            cards[Math.max(curIdx - 1, 0)]?.focus();
            return;
          }
          const curRect = target.getBoundingClientRect();
          const curCenterX = curRect.left + curRect.width / 2;
          const candidates = cards.filter(c => {
            const r = c.getBoundingClientRect();
            return e.key === 'ArrowDown' ? r.top > curRect.bottom - 10 : r.bottom < curRect.top + 10;
          });
          if (candidates.length > 0) {
            e.preventDefault();
            candidates.sort((a, b) => {
              const ra = a.getBoundingClientRect();
              const rb = b.getBoundingClientRect();
              const rowDiff = e.key === 'ArrowDown' ? ra.top - rb.top : rb.top - ra.top;
              if (Math.abs(rowDiff) > 20) return rowDiff;
              return Math.abs(ra.left + ra.width / 2 - curCenterX) - Math.abs(rb.left + rb.width / 2 - curCenterX);
            });
            candidates[0].focus();
          }
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePopoverMouseDownCapture, true);
    window.addEventListener('scroll', handlePopoverScrollOrResize, true);
    window.addEventListener('resize', handlePopoverScrollOrResize);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePopoverMouseDownCapture, true);
      window.removeEventListener('scroll', handlePopoverScrollOrResize, true);
      window.removeEventListener('resize', handlePopoverScrollOrResize);
      closeSelectPopover(false);
      clearSelectSearchHud();
      observer.disconnect();
      if (enhanceTimer) clearTimeout(enhanceTimer);
    };
  }, []);

  return null;
}
