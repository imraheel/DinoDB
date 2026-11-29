import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent
} from 'react';
import { useApp } from '../context/AppState';
import type { TabMeta } from '../context/reducer';
import Menu, { MenuItem, MenuSeparator } from '../components/ui/Menu';
import PromptDialog from '../components/dialogs/PromptDialog';
import ColorSwatches from '../components/ui/ColorSwatches';
import { colorTagStyle } from '../lib/color-tags';
import { useWindowDrag } from '../lib/use-window-drag';
import { ChevronLeftIcon, ChevronRightIcon, PencilIcon, PinIcon, XIcon } from 'lucide-react';

export default function TabBar() {
  const { state, dispatch } = useApp();
  const barRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef(state.tabs);
  tabsRef.current = state.tabs;
  const startDrag = useWindowDrag();
  const dragStateRef = useRef<{
    tabId: string;
    pinned: boolean;
    started: boolean;
    drop: { id: string; position: 'before' | 'after' } | null;
  } | null>(null);
  const [tabMenu, setTabMenu] = useState<{ x: number; y: number; tabId: string } | null>(null);
  const [rename, setRename] = useState<{ tabId: string; initial: string } | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [dragTabId, setDragTabId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: string; position: 'before' | 'after' } | null>(
    null
  );

  const pinnedTabs = state.tabs.filter((t) => t.pinned === true);
  const unpinnedTabs = state.tabs.filter((t) => t.pinned !== true);
  const connectionColors = new Map(state.connections.map((c) => [c.id, c.color]));

  function updateScrollButtons() {
    const element = scrollRef.current;
    if (element === null) return;
    const maxScroll = element.scrollWidth - element.clientWidth;
    setCanScrollLeft(element.scrollLeft > 1);
    setCanScrollRight(element.scrollLeft < maxScroll - 1);
  }

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (element === null) return;
    updateScrollButtons();
    const resizeObserver = new ResizeObserver(updateScrollButtons);
    resizeObserver.observe(element);
    const mutationObserver = new MutationObserver(updateScrollButtons);
    mutationObserver.observe(element, { childList: true });
    return () => {
      resizeObserver.disconnect();
      mutationObserver.disconnect();
    };
  }, []);

  useEffect(() => {
    const element = scrollRef.current;
    if (element === null) return;
    // Let a regular vertical mouse wheel scroll the tabs horizontally.
    const handleWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      event.preventDefault();
      element.scrollLeft += event.deltaY;
    };
    element.addEventListener('wheel', handleWheel, { passive: false });
    return () => element.removeEventListener('wheel', handleWheel);
  }, []);

  function scrollTabs(direction: -1 | 1) {
    const element = scrollRef.current;
    if (element === null) return;
    element.scrollBy({ left: direction * element.clientWidth * 0.75, behavior: 'smooth' });
  }

  function closeTab(tabId: string) {
    dispatch({ type: 'tab/removed', tabId });
    void window.api.closeTab(tabId).catch(() => {});
  }

  function closeOtherTabs(keepTabId: string) {
    for (const tab of state.tabs) {
      if (tab.id === keepTabId) continue;
      dispatch({ type: 'tab/removed', tabId: tab.id });
      void window.api.closeTab(tab.id).catch(() => {});
    }
    dispatch({ type: 'tab/activated', tabId: keepTabId });
  }

  function openTabMenu(event: ReactMouseEvent<HTMLDivElement>, tabId: string) {
    event.preventDefault();
    event.stopPropagation();
    setTabMenu({ x: event.clientX, y: event.clientY, tabId });
  }

  function handleTabMenu(action: () => void) {
    return () => {
      setTabMenu(null);
      action();
    };
  }

  function handleTabMouseDown(event: ReactMouseEvent<HTMLDivElement>, tab: TabMeta) {
    if (event.button !== 0) return;
    const startX = event.clientX;
    const dragState = {
      tabId: tab.id,
      pinned: tab.pinned === true,
      started: false,
      drop: null as { id: string; position: 'before' | 'after' } | null
    };
    dragStateRef.current = dragState;

    const handleMove = (moveEvent: MouseEvent) => {
      if (!dragState.started) {
        if (Math.abs(moveEvent.clientX - startX) < 4) return;
        dragState.started = true;
        setDragTabId(dragState.tabId);
      }
      const group = tabsRef.current.filter((t) => (t.pinned === true) === dragState.pinned);
      let drop: { id: string; position: 'before' | 'after' } | null = null;
      for (const candidate of group) {
        if (candidate.id === dragState.tabId) continue;
        const element = barRef.current?.querySelector<HTMLElement>(
          `[data-tab-id="${candidate.id}"]`
        );
        if (element === undefined || element === null) continue;
        const rect = element.getBoundingClientRect();
        if (moveEvent.clientX < rect.left + rect.width / 2) {
          drop = { id: candidate.id, position: 'before' };
          break;
        }
        drop = { id: candidate.id, position: 'after' };
      }
      dragState.drop = drop;
      setDropTarget((prev) => {
        if (prev === null && drop === null) return prev;
        if (
          prev !== null &&
          drop !== null &&
          prev.id === drop.id &&
          prev.position === drop.position
        ) {
          return prev;
        }
        return drop;
      });
    };

    const handleUp = (upEvent: MouseEvent | null) => {
      dragStateRef.current = null;
      // null: the tab bar unmounted mid-drag; just drop the listeners.
      if (upEvent === null) return;
      if (dragState.started && dragState.drop !== null) {
        dispatch({
          type: 'tab/reordered',
          tabId: dragState.tabId,
          targetId: dragState.drop.id,
          position: dragState.drop.position
        });
      }
      setDragTabId(null);
      setDropTarget(null);
    };

    startDrag({ onMove: handleMove, onEnd: handleUp });
  }

  function renderTab(tab: TabMeta) {
    const active = tab.id === state.activeTabId;
    const pinned = tab.pinned === true;
    const dragging = dragTabId === tab.id;
    const dropBefore = dropTarget?.id === tab.id && dropTarget.position === 'before';
    const dropAfter = dropTarget?.id === tab.id && dropTarget.position === 'after';
    const colorClass = colorTagStyle(tab.color)?.solid ?? null;
    const connectionColorClass =
      colorTagStyle(connectionColors.get(tab.connectionId))?.solid ?? null;
    return (
      <div
        key={tab.id}
        data-tab-id={tab.id}
        title={tab.title}
        onMouseDown={(event) => handleTabMouseDown(event, tab)}
        onContextMenu={(event) => openTabMenu(event, tab.id)}
        className={`window-no-drag group relative flex h-[30px] items-center ${
          pinned ? 'w-40 shrink-0' : 'min-w-40 max-w-52 flex-1'
        } ${dragging ? 'opacity-50' : ''} ${active ? 'z-10 rounded-t-[10px] bg-bg' : ''}`}
      >
        {active ? (
          <>
            <span
              aria-hidden
              className="pointer-events-none absolute bottom-0 -left-[10px] h-[10px] w-[10px] bg-[radial-gradient(circle_at_0_0,transparent_9.5px,var(--color-bg)_10px)]"
            />
            <span
              aria-hidden
              className="pointer-events-none absolute bottom-0 -right-[10px] h-[10px] w-[10px] bg-[radial-gradient(circle_at_100%_0,transparent_9.5px,var(--color-bg)_10px)]"
            />
          </>
        ) : (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 bottom-1 rounded-[8px] transition-colors duration-100 group-hover:bg-sidebar-hover"
          />
        )}
        {connectionColorClass !== null ? (
          <span
            aria-hidden
            className={`pointer-events-none absolute top-0 left-1/2 h-[2px] w-8 -translate-x-1/2 rounded-b-full ${connectionColorClass} ${
              active ? '' : 'opacity-70'
            }`}
          />
        ) : null}
        {dropBefore ? (
          <span className="pointer-events-none absolute top-1 bottom-1 -left-px w-[2px] rounded-full bg-accent" />
        ) : null}
        {dropAfter ? (
          <span className="pointer-events-none absolute top-1 bottom-1 -right-px w-[2px] rounded-full bg-accent" />
        ) : null}
        <button
          type="button"
          onClick={() => dispatch({ type: 'tab/activated', tabId: tab.id })}
          className={`relative flex h-full min-w-0 flex-1 items-center gap-1.5 pl-3 text-left text-ui ${
            active ? '' : 'pb-1'
          } ${active ? 'font-medium text-label' : 'text-label-secondary'}`}
        >
          {pinned ? (
            <span className={`shrink-0 ${active ? 'text-label-secondary' : 'text-label-tertiary'}`}>
              <PinIcon size={11} />
            </span>
          ) : null}
          {colorClass !== null ? (
            <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${colorClass}`} />
          ) : null}
          <span className="min-w-0 truncate">{tab.title}</span>
        </button>
        <button
          type="button"
          aria-label={`Close ${tab.title}`}
          onClick={(event) => {
            event.stopPropagation();
            closeTab(tab.id);
          }}
          className={`relative mr-2 ml-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] text-label-tertiary transition-colors duration-100 hover:bg-well hover:text-label ${
            active ? '' : 'mb-1'
          }`}
        >
          <XIcon size={11} strokeWidth={2.5} />
        </button>
      </div>
    );
  }

  const menuTab = tabMenu !== null ? state.tabs.find((t) => t.id === tabMenu.tabId) : undefined;

  return (
    <div ref={barRef} className="flex h-9 shrink-0 items-end bg-chrome select-none">
      {pinnedTabs.length > 0 ? (
        <div className="flex shrink-0 items-end gap-1 px-3">{pinnedTabs.map(renderTab)}</div>
      ) : null}
      {canScrollLeft ? (
        <button
          type="button"
          aria-label="Scroll tabs left"
          onClick={() => scrollTabs(-1)}
          className="window-no-drag mb-1 ml-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] text-label-secondary hover:bg-sidebar-hover hover:text-label"
        >
          <ChevronLeftIcon size={14} />
        </button>
      ) : null}
      <div
        ref={scrollRef}
        onScroll={updateScrollButtons}
        className="scrollbar-none flex h-full min-w-0 flex-1 items-end gap-1 overflow-x-auto px-3"
      >
        {unpinnedTabs.map(renderTab)}
      </div>
      {canScrollRight ? (
        <button
          type="button"
          aria-label="Scroll tabs right"
          onClick={() => scrollTabs(1)}
          className="window-no-drag mb-1 mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] text-label-secondary hover:bg-sidebar-hover hover:text-label"
        >
          <ChevronRightIcon size={14} />
        </button>
      ) : null}
      {tabMenu !== null && menuTab !== undefined ? (
        <Menu
          x={tabMenu.x}
          y={tabMenu.y}
          onClose={() => setTabMenu(null)}
          className="window-no-drag"
        >
          <MenuItem
            icon={<PinIcon size={14} />}
            onClick={handleTabMenu(() =>
              dispatch({
                type: 'tab/pinned',
                tabId: menuTab.id,
                pinned: menuTab.pinned !== true
              })
            )}
          >
            {menuTab.pinned === true ? 'Unpin tab' : 'Pin tab'}
          </MenuItem>
          <MenuItem
            icon={<PencilIcon size={14} />}
            onClick={handleTabMenu(() => setRename({ tabId: menuTab.id, initial: menuTab.title }))}
          >
            Rename tab
          </MenuItem>
          <MenuSeparator />
          <ColorSwatches
            label="Tab color"
            value={menuTab.color}
            onChange={(color) =>
              handleTabMenu(() => dispatch({ type: 'tab/colored', tabId: menuTab.id, color }))()
            }
            className="px-3 py-1"
          />
          <MenuSeparator />
          <MenuItem icon={<XIcon size={14} />} onClick={handleTabMenu(() => closeTab(menuTab.id))}>
            Close tab
          </MenuItem>
          {state.tabs.length > 1 ? (
            <MenuItem
              icon={<XIcon size={14} />}
              onClick={handleTabMenu(() => closeOtherTabs(menuTab.id))}
            >
              Close other tabs
            </MenuItem>
          ) : null}
        </Menu>
      ) : null}
      <PromptDialog
        open={rename !== null}
        title="Rename tab"
        label="Title"
        initial={rename?.initial ?? ''}
        confirmLabel="Rename"
        onConfirm={(value) => {
          if (rename !== null) {
            dispatch({ type: 'tab/retitled', tabId: rename.tabId, title: value });
          }
        }}
        onClose={() => setRename(null)}
      />
    </div>
  );
}
