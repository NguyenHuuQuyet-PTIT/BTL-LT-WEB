import { useEffect, useRef, useState } from "react";

const edge = 16;
const dragThreshold = 5;
const keyboardStep = 24;
const directions = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};

function withinViewport(left, top, { width, height }) {
  return {
    left: Math.max(edge, Math.min(left, window.innerWidth - width - edge)),
    top: Math.max(edge, Math.min(top, window.innerHeight - height - edge)),
    width,
    height,
  };
}

function placeTrigger(left, top, bounds) {
  const position = withinViewport(left, top, bounds);
  return {
    ...position,
    bottom: window.innerHeight - position.top - position.height,
    opensBelow: position.top + position.height / 2 < window.innerHeight / 2,
    badgeOnLeft: window.innerWidth - position.left - position.width < 110,
  };
}

export default function useWeatherPosition() {
  const triggerRef = useRef(null);
  const panelRef = useRef(null);
  const gesture = useRef(null);
  const suppressClick = useRef(false);
  const [triggerPosition, setTriggerPosition] = useState(null);
  const [panelPosition, setPanelPosition] = useState(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    function resize() {
      setTriggerPosition((position) => position && placeTrigger(position.left, position.top, position));
      setPanelPosition((position) => {
        if (!position) return null;
        const rect = panelRef.current?.getBoundingClientRect();
        return withinViewport(position.left, position.top, rect?.width ? rect : position);
      });
    }
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  function moveTrigger(left, top, bounds) {
    setTriggerPosition(placeTrigger(left, top, bounds));
    setPanelPosition(null);
  }

  function beginDrag(event, part) {
    if (gesture.current || !event.isPrimary || event.button !== 0) return;
    const element = part === "trigger" ? triggerRef.current : panelRef.current;
    if (!element) return;
    suppressClick.current = false;
    gesture.current = {
      part,
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      bounds: element.getBoundingClientRect(),
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event) {
    const drag = gesture.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < dragThreshold) return;
      drag.moved = true;
      setDragging(true);
    }
    const { left, top } = drag.bounds;
    if (drag.part === "trigger") moveTrigger(left + dx, top + dy, drag.bounds);
    else setPanelPosition(withinViewport(left + dx, top + dy, drag.bounds));
  }

  function endDrag(event) {
    const drag = gesture.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const touchTrigger = drag.part === "trigger" && event.pointerType === "touch" && event.type === "pointerup";
    gesture.current = null;
    setDragging(false);
    // A touch drag can suppress the browser's next synthesized click.
    if (touchTrigger && !drag.moved) triggerRef.current.click();
    suppressClick.current = drag.part === "trigger" && (drag.moved || touchTrigger);
  }

  function allowTriggerClick(event) {
    if (suppressClick.current && event.detail !== 0) {
      event.preventDefault();
      event.stopPropagation();
    }
    suppressClick.current = false;
  }

  function moveWithKeyboard(event) {
    const direction = directions[event.key];
    if (!event.shiftKey || !direction) return;
    event.preventDefault();
    const rect = triggerRef.current.getBoundingClientRect();
    moveTrigger(rect.left + direction[0] * keyboardStep, rect.top + direction[1] * keyboardStep, rect);
  }

  function dragHandlers(part) {
    return {
      onPointerDown: (event) => beginDrag(event, part),
      onPointerMove: moveDrag,
      onPointerUp: endDrag,
      onPointerCancel: endDrag,
      onLostPointerCapture: endDrag,
    };
  }

  return { triggerRef, panelRef, triggerPosition, panelPosition, dragging, dragHandlers, allowTriggerClick, moveWithKeyboard };
}
