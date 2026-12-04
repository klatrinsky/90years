function element(tag, { text, className } = {}) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function photoFrame(photo, { eager = false } = {}) {
  const frame = element("figure", { className: "photo" });

  if (photo.src) {
    const image = element("img");
    image.alt = photo.alt || "";
    image.loading = eager ? "eager" : "lazy";
    image.decoding = "async";
    if (photo.width && photo.height) {
      image.width = photo.width;
      image.height = photo.height;
    }

    image.src = photo.src;
    frame.append(image);
  } else {
    frame.append(element("div", {
      className: "photo-area placeholder",
      text: photo.placeholder,
    }));
  }

  if (photo.caption) {
    frame.append(element("figcaption", { text: photo.caption }));
  }

  return frame;
}

function renderAlbum({ subject, home, greeting }, homeContent, portraitContent, greetingContent) {
  const portrait = photoFrame({
    ...home?.portrait,
    src: home?.portrait?.src?.trim(),
    placeholder: home?.portrait?.placeholder?.trim() || "Место для портрета",
  }, { eager: true });
  const familyPhoto = photoFrame(greeting.photo);

  const details = [];
  if (subject?.name?.trim()) {
    details.push(element("p", { className: "person-name", text: subject.name.trim() }));
  }
  const birthDate = subject?.birthDate?.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
    const date = new Date(birthDate);
    if (Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === birthDate) {
      const time = element("time", { text: archiveDateFormat.format(date) });
      time.dateTime = birthDate;
      const paragraph = element("p", { className: "birth-date" });
      paragraph.append(time);
      details.push(paragraph);
    }
  }
  if (home?.intro?.trim()) {
    details.push(element("p", { className: "hero-intro prose", text: home.intro.trim() }));
  }
  homeContent.replaceChildren(...details);
  portraitContent.replaceChildren(portrait);
  greetingContent.replaceChildren(
    element("p", { className: "prose", text: greeting.text }),
    familyPhoto,
  );
}

function renderBiography(chapters, target) {
  if (chapters.length === 0) {
    target.textContent = "Главы биографии появятся здесь.";
    return;
  }

  const timeline = element("ol", { className: "timeline" });
  timeline.setAttribute("role", "list");
  for (const chapter of chapters) {
    const item = element("li", { className: "chapter" });
    if (chapter.date) {
      item.append(element("p", { className: "chapter-date", text: chapter.date }));
    }
    const copy = element("div", { className: "chapter-copy" });
    copy.append(
      element("h3", { className: "chapter-title", text: chapter.title }),
      element("p", { className: "prose", text: chapter.text }),
    );
    item.append(copy);
    timeline.append(item);
  }
  target.replaceChildren(timeline);
}

async function loadContent(path, render, ...selectors) {
  const targets = selectors.map((selector) => document.querySelector(selector));
  try {
    const response = await fetch(path);
    if (!response.ok) {
      throw new Error(`Не удалось загрузить ${path} (HTTP ${response.status}).`);
    }
    return await render(await response.json(), ...targets);
  } catch (error) {
    for (const target of targets) {
      target.replaceChildren(element("p", {
        className: "notice",
        text: "Не удалось открыть материалы. Попробуйте обновить страницу.",
      }));
    }
    console.error(error);
  }
}

// Учитываем высоту меню при переходах по ссылкам, в том числе при увеличении текста.
const header = document.querySelector(".site-header");
function updateHeaderHeight() {
  document.documentElement.style.setProperty("--header-height", `${header.offsetHeight}px`);
}
updateHeaderHeight();
new ResizeObserver(updateHeaderHeight).observe(header);

async function loadArchive(catalog, gallery) {
  const geography = await loadContent("./content/places.json", async (places) => {
    const { renderGeography } = await import("./geography.mjs");
    return { places, renderGeography };
  }, "#geography-content");
  const placesById = new Map(geography?.places.map((place) => [place.id, place]));
  let selectPlace;
  const showOnMap = ({ placeId, id }) => selectPlace(placeId, id);
  const archive = renderPhotoCatalog(catalog, gallery, placesById, showOnMap);
  if (geography) {
    selectPlace = geography.renderGeography(geography.places, archive, document.querySelector("#geography-content"));
  }
}

const initialHash = location.hash;
Promise.all([
  loadContent("./content/album.json", renderAlbum, "#home-content", "#portrait-content", "#greeting-content"),
  loadContent("./content/biography.json", renderBiography, "#biography-content"),
  loadContent("./content/photos.json", loadArchive, "#gallery-content"),
]).then(() => {
  // При прямом переходе материалы могут сдвинуть заголовок после открытия страницы.
  if (initialHash && location.hash === initialHash) {
    document.getElementById(initialHash.slice(1))?.scrollIntoView();
  }
});
