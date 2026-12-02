function element(tag, { text, className } = {}) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function photoFrame(photo, { eager = false, inGallery = false } = {}) {
  const frame = element("figure", { className: "photo" });

  if (photo.src) {
    const image = element("img");
    image.src = photo.src;
    image.alt = photo.alt;
    image.loading = eager ? "eager" : "lazy";
    image.decoding = "async";
    if (photo.width && photo.height) {
      image.width = photo.width;
      image.height = photo.height;
    }

    if (inGallery) {
      const area = element("div", { className: "photo-area" });
      area.append(image);
      frame.append(area);
    } else {
      frame.append(image);
    }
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

function renderAlbum({ home, greeting }, homeContent, greetingContent) {
  const portrait = photoFrame(home.portrait, { eager: true });
  const familyPhoto = photoFrame(greeting.photo);

  homeContent.replaceChildren(
    element("p", { className: "person-name", text: home.name }),
    element("p", { className: "birth-date", text: home.birthDate }),
    element("p", { className: "prose", text: home.intro }),
  );
  document.querySelector("#portrait-content").replaceChildren(portrait);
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

function renderGallery(groups, target) {
  if (groups.length === 0) {
    target.textContent = "Фотографии появятся здесь.";
    return;
  }

  const album = document.createDocumentFragment();
  for (const group of groups) {
    const period = element("div", { className: "gallery-group" });
    if (group.title) {
      period.append(element("h3", { text: group.title }));
    }

    const grid = element("div", { className: "gallery-grid" });
    for (const photo of group.photos) {
      grid.append(photoFrame(photo, { inGallery: true }));
    }
    period.append(grid);
    album.append(period);
  }
  target.replaceChildren(album);
}

async function loadContent(path, render, ...selectors) {
  const targets = selectors.map((selector) => document.querySelector(selector));
  try {
    const response = await fetch(path);
    if (!response.ok) {
      throw new Error(`Не удалось загрузить ${path} (HTTP ${response.status}).`);
    }
    render(await response.json(), ...targets);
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

const initialHash = location.hash;
Promise.all([
  loadContent("./content/album.json", renderAlbum, "#home-content", "#greeting-content"),
  loadContent("./content/biography.json", renderBiography, "#biography-content"),
  loadContent("./content/gallery.json", renderGallery, "#gallery-content"),
]).then(() => {
  // При прямом переходе материалы могут сдвинуть заголовок после открытия страницы.
  if (initialHash && location.hash === initialHash) {
    document.getElementById(initialHash.slice(1))?.scrollIntoView();
  }
});
