async function loadCollection(path) {
  const response = await fetch(path);
  if (!response.ok) {
    throw new Error(`Не удалось загрузить файл ${path} (HTTP ${response.status}).`);
  }

  const entries = await response.json();
  if (!Array.isArray(entries)) {
    throw new Error(`Файл ${path} должен содержать массив.`);
  }
}

const contentStatus = document.querySelector("#content-status");

Promise.all([
  loadCollection("./content/biography.json"),
  loadCollection("./content/gallery.json"),
])
  .then(() => {
    contentStatus.textContent = "Файлы биографии и фотоальбома загружены.";
  })
  .catch((error) => {
    contentStatus.textContent = "Не удалось загрузить данные. Проверьте локальный HTTP-сервер и файлы в папке content.";
    console.error(error);
  });
