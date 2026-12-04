function createPhotoViewer(photos, showOnMap) {
  const dialog = document.querySelector("#photo-viewer");
  const stage = dialog.querySelector("#viewer-stage");
  const image = dialog.querySelector("#viewer-image");
  const message = dialog.querySelector("#viewer-message");
  const counter = dialog.querySelector("#viewer-counter");
  const details = dialog.querySelector("#viewer-details");
  const date = dialog.querySelector("#viewer-date");
  const caption = dialog.querySelector("#viewer-caption");
  const location = dialog.querySelector("#viewer-location");
  const place = dialog.querySelector("#viewer-place");
  const mapButton = dialog.querySelector("#viewer-map");
  const inscription = dialog.querySelector("#viewer-inscription");
  const quote = dialog.querySelector("#viewer-quote");
  const close = dialog.querySelector("#viewer-close");
  const previous = dialog.querySelector("#viewer-prev");
  const next = dialog.querySelector("#viewer-next");
  const smaller = dialog.querySelector("#viewer-smaller");
  const larger = dialog.querySelector("#viewer-larger");
  const maxZoom = 5;

  let current = 0;
  let opener;
  let scrollPosition;
  let photoForMap;
  let zoom = 1;
  let x = 0;
  let y = 0;

  const pointers = new Map();
  let start;
  let pinched = false;

  function applyTransform() {
    const maxX = Math.max(0, (image.offsetWidth * zoom - stage.clientWidth) / 2);
    const maxY = Math.max(0, (image.offsetHeight * zoom - stage.clientHeight) / 2);
    x = Math.max(-maxX, Math.min(maxX, x));
    y = Math.max(-maxY, Math.min(maxY, y));
    image.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
    stage.classList.toggle("is-zoomed", zoom > 1);
    smaller.disabled = image.hidden || zoom === 1;
    larger.disabled = image.hidden || zoom === maxZoom;
  }

  function changeZoom(value) {
    const nextZoom = Math.min(maxZoom, Math.max(1, value));
    x *= nextZoom / zoom;
    y *= nextZoom / zoom;
    zoom = nextZoom;
    applyTransform();
  }

  function show(index) {
    current = (index + photos.length) % photos.length;
    const photo = photos[current];
    pointers.clear();
    start = null;
    pinched = false;
    counter.textContent = `${current + 1} из ${photos.length}`;
    date.textContent = photo.displayDate;
    caption.textContent = photo.caption || photo.title || "";
    quote.textContent = photo.inscription || "";
    inscription.hidden = !photo.inscription;
    location.hidden = !photo.placeName;
    place.textContent = photo.placeName ? `Место съёмки — ${photo.placeName}` : "";
    if (location.hidden && document.activeElement === mapButton) close.focus();
    details.hidden = !date.textContent && !caption.textContent && inscription.hidden && location.hidden;
    details.scrollTop = 0;

    // Пока загружается новый снимок, прежний кадр не виден.
    image.hidden = true;
    image.alt = photo.alt || caption.textContent || `Фотография ${current + 1}`;
    message.textContent = "Загрузка фотографии…";
    message.hidden = false;
    stage.setAttribute("aria-busy", "true");
    x = y = 0;
    zoom = 1;
    applyTransform();
    image.src = photo.full;
  }

  image.addEventListener("load", () => {
    if (!dialog.open) return;
    image.hidden = false;
    message.hidden = true;
    stage.setAttribute("aria-busy", "false");
    applyTransform();
  });
  image.addEventListener("error", () => {
    if (!dialog.open) return;
    message.textContent = "Не удалось загрузить фотографию.";
    stage.setAttribute("aria-busy", "false");
  });

  function navigate(step) {
    if (photos.length > 1) show(current + step);
  }

  close.addEventListener("click", () => dialog.close());
  mapButton.addEventListener("click", () => {
    photoForMap = photos[current];
    dialog.close();
  });
  previous.addEventListener("click", () => navigate(-1));
  next.addEventListener("click", () => navigate(1));
  smaller.addEventListener("click", () => changeZoom(zoom / 1.5));
  larger.addEventListener("click", () => changeZoom(zoom * 1.5));

  dialog.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      navigate(event.key === "ArrowLeft" ? -1 : 1);
    }
  });

  dialog.addEventListener("close", () => {
    document.documentElement.classList.remove("viewing-photo");
    image.removeAttribute("src");
    pointers.clear();
    if (photoForMap) {
      const photo = photoForMap;
      photoForMap = null;
      showOnMap(photo);
    } else {
      opener.focus({ preventScroll: true });
      window.scrollTo(scrollPosition.x, scrollPosition.y);
    }
  });
  new ResizeObserver(applyTransform).observe(stage);

  function gesture() {
    const [first, second] = pointers.values();
    if (!second) return { x: first.x, y: first.y };
    return {
      x: (first.x + second.x) / 2,
      y: (first.y + second.y) / 2,
      distance: Math.hypot(first.x - second.x, first.y - second.y),
    };
  }

  function rememberGesture() {
    start = { ...gesture(), zoom, offsetX: x, offsetY: y };
  }

  stage.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || image.hidden || pointers.size === 2) return;
    stage.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    pinched ||= pointers.size === 2;
    rememberGesture();
  });

  stage.addEventListener("pointermove", (event) => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const center = gesture();
    if (pointers.size === 2 && start.distance > 0) {
      const bounds = stage.getBoundingClientRect();
      zoom = Math.min(maxZoom, Math.max(1, start.zoom * center.distance / start.distance));
      const ratio = zoom / start.zoom;
      const originX = bounds.left + bounds.width / 2;
      const originY = bounds.top + bounds.height / 2;
      x = center.x - originX - (start.x - originX - start.offsetX) * ratio;
      y = center.y - originY - (start.y - originY - start.offsetY) * ratio;
    } else if (zoom > 1) {
      x = start.offsetX + center.x - start.x;
      y = start.offsetY + center.y - start.y;
    }
    applyTransform();
  });

  function finishGesture(event) {
    if (!pointers.delete(event.pointerId)) return;
    if (pointers.size) {
      rememberGesture();
      return;
    }
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    const swipe = event.type === "pointerup" && event.pointerType !== "mouse" &&
      !pinched && start.zoom === 1 && Math.abs(dx) >= 55 && Math.abs(dx) > Math.abs(dy) * 1.4;
    start = null;
    pinched = false;
    if (swipe) navigate(dx < 0 ? 1 : -1);
  }

  stage.addEventListener("pointerup", finishGesture);
  stage.addEventListener("pointercancel", finishGesture);
  stage.addEventListener("lostpointercapture", finishGesture);

  previous.disabled = next.disabled = photos.length < 2;
  return (index, button) => {
    opener = button;
    scrollPosition = { x: window.scrollX, y: window.scrollY };
    document.documentElement.classList.add("viewing-photo");
    dialog.showModal();
    show(index);
  };
}
