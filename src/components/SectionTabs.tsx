import { useCallback, useEffect, useRef, useState } from 'react';
import { useT } from '../lib/i18n';
import { Icon, type IconName } from './Icons';

export interface SectionTab<T extends string> {
  id: T;
  label: string;
  icon: IconName;
}

/** Tabs that share the width equally and scroll sideways, with arrows, when they do not fit. */
export function SectionTabs<T extends string>({
  tabs,
  active,
  onSelect,
  ariaLabel,
}: {
  tabs: Array<SectionTab<T>>;
  active: T;
  onSelect: (id: T) => void;
  ariaLabel: string;
}) {
  const t = useT();
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const [scroll, setScroll] = useState({ overflow: false, left: false, right: false });
  const labels = tabs.map((tab) => tab.label).join('|');

  const update = useCallback(() => {
    const wrap = wrapRef.current;
    const list = listRef.current;
    if (!wrap || !list) return;
    // Compared with the whole row, so the arrows themselves never cause the overflow.
    const overflow = list.scrollWidth > wrap.clientWidth + 2;
    const max = list.scrollWidth - list.clientWidth;
    const left = overflow && list.scrollLeft > 2;
    const right = overflow && list.scrollLeft < max - 2;
    setScroll((prev) => (prev.overflow === overflow && prev.left === left && prev.right === right ? prev : { overflow, left, right }));
  }, []);

  useEffect(() => {
    update();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    if (wrapRef.current) observer?.observe(wrapRef.current);
    if (listRef.current) observer?.observe(listRef.current);
    window.addEventListener('resize', update);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [update, labels]);

  useEffect(() => {
    const list = listRef.current;
    const button = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!list || !button) return;
    const listBox = list.getBoundingClientRect();
    const box = button.getBoundingClientRect();
    if (box.left < listBox.left) list.scrollBy({ left: box.left - listBox.left - 8 });
    else if (box.right > listBox.right) list.scrollBy({ left: box.right - listBox.right + 8 });
  }, [active, labels, scroll.overflow]);

  const move = (direction: -1 | 1) => {
    const list = listRef.current;
    list?.scrollBy({ left: direction * Math.max(120, list.clientWidth * 0.6), behavior: 'smooth' });
  };

  const arrow = (direction: -1 | 1) => {
    const label = t(direction === -1 ? 'more.scrollTabsLeft' : 'more.scrollTabsRight');
    return (
      <button
        type="button"
        className="section-tabs-arrow"
        onClick={() => move(direction)}
        disabled={direction === -1 ? !scroll.left : !scroll.right}
        aria-label={label}
        title={label}
      >
        <Icon name={direction === -1 ? 'left' : 'right'} size={16} />
      </button>
    );
  };

  return (
    <div ref={wrapRef} className="section-tabs-wrap">
      {scroll.overflow && arrow(-1)}
      <div ref={listRef} className="segmented section-tabs" role="tablist" aria-label={ariaLabel} onScroll={update}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active === tab.id}
            className={active === tab.id ? 'active' : ''}
            onClick={() => onSelect(tab.id)}
          >
            <Icon name={tab.icon} size={18} /> {tab.label}
          </button>
        ))}
      </div>
      {scroll.overflow && arrow(1)}
    </div>
  );
}
