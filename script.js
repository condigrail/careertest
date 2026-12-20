"use strict";

// Вся информация о текущем прохождении живёт только в памяти этой страницы.
// Здесь нет запросов к серверу, cookies или localStorage.
let currentQuestion = 0;
let answers = [];
let shuffledOptions = [];

const homeScreen = document.getElementById("home-screen");
const quizScreen = document.getElementById("quiz-screen");
const resultsScreen = document.getElementById("results-screen");
const startButton = document.getElementById("start-button");
const previousButton = document.getElementById("previous-button");
const nextButton = document.getElementById("next-button");
const questionTitle = document.getElementById("question-title");
const answersList = document.getElementById("answers-list");

// Помощник для создания элементов. Текст вставляется именно как текст, не HTML.
function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

// Проверяем данные до запуска, чтобы ошибка в файле вопросов не дала неверный итог.
function validateData() {
  if (QUESTIONS.length !== 45 || PROFILES.length !== 8) {
    throw new Error("Ожидаются 45 вопросов и 8 направлений.");
  }
  const maximums = {};
  PROFILES.forEach(function (profile) { maximums[profile.code] = 0; });
  if (Object.keys(maximums).length !== 8) throw new Error("Повтор кода направления.");

  QUESTIONS.forEach(function (question, index) {
    if (question.id !== index + 1 || question.options.length !== 4) {
      throw new Error("Неверный номер вопроса или количество ответов.");
    }
    const directions = new Set(question.options.map(function (option) { return option.direction; }));
    const ids = new Set(question.options.map(function (option) { return option.id; }));
    if (directions.size !== 4 || ids.size !== 4) throw new Error("Повтор внутри вопроса.");
    directions.forEach(function (code) {
      if (!Object.hasOwn(maximums, code)) throw new Error("Неизвестное направление.");
      maximums[code] += 1;
    });
  });
  PROFILES.forEach(function (profile) {
    if (maximums[profile.code] !== profile.maxScore) throw new Error("Максимум не совпал с документом.");
  });
}

// Перемешивание Фишера — Йетса. Исходный массив вопросов не меняется.
function shuffle(options) {
  const copy = options.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const randomIndex = Math.floor(Math.random() * (i + 1));
    const temporary = copy[i];
    copy[i] = copy[randomIndex];
    copy[randomIndex] = temporary;
  }
  return copy;
}

function showScreen(screen) {
  homeScreen.hidden = screen !== homeScreen;
  quizScreen.hidden = screen !== quizScreen;
  resultsScreen.hidden = screen !== resultsScreen;
}

function startTest() {
  currentQuestion = 0;
  answers = new Array(QUESTIONS.length).fill(null);
  // Порядок создаётся один раз на прохождение и сохраняется при переходах назад.
  shuffledOptions = QUESTIONS.map(function (question) { return shuffle(question.options); });
  document.getElementById("quiz-error").hidden = true;
  showScreen(quizScreen);
  renderQuestion();
}

function updateProgress() {
  const count = answers.filter(function (answer) { return answer !== null; }).length;
  document.getElementById("answered-counter").textContent = "Отвечено: " + count + " из " + QUESTIONS.length;
  document.getElementById("progress-percent").textContent = Math.round(count / QUESTIONS.length * 100) + " %";
  document.getElementById("quiz-progress").value = count;
  nextButton.disabled = answers[currentQuestion] === null;
}

function renderQuestion() {
  const question = QUESTIONS[currentQuestion];
  document.getElementById("question-counter").textContent = "Вопрос " + (currentQuestion + 1) + " из " + QUESTIONS.length;
  document.getElementById("block-title").textContent = question.block;
  questionTitle.textContent = question.text;
  answersList.replaceChildren();

  shuffledOptions[currentQuestion].forEach(function (option) {
    const label = makeElement("label", "answer");
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "answer";
    input.value = option.id;
    input.required = true;
    input.setAttribute("aria-describedby", "choice-hint");
    input.checked = answers[currentQuestion] === option.id;
    label.classList.toggle("is-selected", input.checked);
    label.append(input, makeElement("span", "", option.text));

    input.addEventListener("change", function () {
      answers[currentQuestion] = option.id;
      // Обновляем оформление без перестройки вариантов: фокус клавиатуры не теряется.
      answersList.querySelectorAll(".answer").forEach(function (item) {
        item.classList.toggle("is-selected", item.querySelector("input").checked);
      });
      updateProgress();
    });
    answersList.append(label);
  });

  previousButton.disabled = currentQuestion === 0;
  nextButton.textContent = currentQuestion === QUESTIONS.length - 1 ? "Посмотреть результаты →" : "Далее →";
  updateProgress();
  questionTitle.focus();
}

// Чистая функция расчёта: один допустимый ответ на каждый из 45 вопросов.
// Она не читает экран, не меняет ответы и поэтому легко проверяется отдельно.
function calculateResults(selectedAnswers) {
  if (!Array.isArray(selectedAnswers) || selectedAnswers.length !== QUESTIONS.length) {
    throw new Error("Необходимо ответить на все 45 вопросов.");
  }
  const scores = {};
  PROFILES.forEach(function (profile) { scores[profile.code] = 0; });
  QUESTIONS.forEach(function (question, index) {
    const option = question.options.find(function (answer) { return answer.id === selectedAnswers[index]; });
    if (!option) throw new Error("В вопросе " + question.id + " нет допустимого ответа.");
    scores[option.direction] += 1;
  });

  const rows = PROFILES.map(function (profile, index) {
    return {
      profile: profile,
      order: index,
      score: scores[profile.code],
      max: profile.maxScore,
      percent: scores[profile.code] / profile.maxScore * 100
    };
  });
  // Сравниваем дроби через перекрёстное умножение, без округления процентов.
  rows.sort(function (a, b) {
    return (b.score * a.max - a.score * b.max) || (a.order - b.order);
  });
  const leader = rows[0];
  rows.forEach(function (row) {
    const difference = leader.score * row.max - row.score * leader.max;
    row.isLeader = difference === 0;
    // (балл лидера / максимум лидера) - (балл / максимум) <= 0,10.
    // Все величины ниже целые: граничное значение включается точно.
    row.isRecommended = difference * 10 <= leader.max * row.max;
  });
  return rows;
}

function formatPercent(percent) {
  return percent.toLocaleString("ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " %";
}

function renderResults(rows) {
  const recommended = rows.filter(function (row) { return row.isRecommended; });
  const leaders = rows.filter(function (row) { return row.isLeader; });
  document.getElementById("profile-type").textContent = recommended.length === 1 ? "Основное рекомендованное направление" : "Смешанный профиль";
  let explanation = recommended.length === 1
    ? "Остальные направления отстают от лидера более чем на 10 процентных пунктов."
    : "В профиль вошли все направления в пределах 10 процентных пунктов от лидера, включая его самого.";
  if (leaders.length > 1) explanation += " Несколько направлений делят первое место и являются равнозначными рекомендациями.";
  document.getElementById("profile-explanation").textContent = explanation;

  const cards = document.getElementById("recommendations");
  cards.replaceChildren();
  recommended.forEach(function (row) {
    const card = makeElement("article", "recommendation");
    const label = row.isLeader ? (leaders.length > 1 ? "Равнозначный лидер" : "Лидирующее направление") : "Также входит в ваш профиль";
    card.append(
      makeElement("p", "recommendation-label", label),
      makeElement("h2", "", row.profile.name),
      makeElement("p", "", row.profile.description),
      makeElement("p", "career-text", "Возможные траектории: " + row.profile.careers),
      makeElement("p", "score-text", row.score + " из " + row.max + " баллов · " + formatPercent(row.percent))
    );
    cards.append(card);
  });

  const chart = document.getElementById("results-chart");
  chart.replaceChildren();
  rows.forEach(function (row) {
    const item = makeElement("div", "chart-row");
    item.classList.toggle("recommended", row.isRecommended);
    const label = makeElement("div", "chart-label");
    label.append(makeElement("h3", "", row.profile.name), makeElement("span", "chart-value", formatPercent(row.percent)));
    const track = makeElement("div", "bar-track");
    track.setAttribute("aria-hidden", "true");
    const fill = makeElement("div", "bar-fill");
    fill.style.width = row.percent + "%";
    track.append(fill);
    const note = row.isRecommended ? " — входит в рекомендованный профиль" : "";
    item.append(label, track, makeElement("p", "chart-score", row.score + " из " + row.max + " баллов" + note));
    chart.append(item);
  });
  showScreen(resultsScreen);
  document.getElementById("results-title").focus();
}

function renderDirections() {
  const list = document.getElementById("directions-list");
  PROFILES.forEach(function (profile) {
    const card = makeElement("details", "direction-card");
    card.append(
      makeElement("summary", "", profile.name),
      makeElement("p", "", profile.description),
      makeElement("p", "career-text", "Возможные траектории: " + profile.careers)
    );
    list.append(card);
  });
}

startButton.addEventListener("click", startTest);
document.getElementById("restart-button").addEventListener("click", startTest);
previousButton.addEventListener("click", function () {
  if (currentQuestion > 0) {
    currentQuestion -= 1;
    renderQuestion();
  }
});
document.getElementById("question-form").addEventListener("submit", function (event) {
  event.preventDefault();
  if (answers[currentQuestion] === null) return;
  if (currentQuestion < QUESTIONS.length - 1) {
    currentQuestion += 1;
    renderQuestion();
    return;
  }
  try {
    renderResults(calculateResults(answers));
  } catch (error) {
    const message = document.getElementById("quiz-error");
    message.textContent = error.message;
    message.hidden = false;
  }
});
document.getElementById("home-button").addEventListener("click", function () {
  answers = [];
  shuffledOptions = [];
  currentQuestion = 0;
  showScreen(homeScreen);
  document.getElementById("home-title").focus();
});

try {
  validateData();
  renderDirections();
  startButton.disabled = false;
} catch (error) {
  document.getElementById("load-error").textContent = "Не удалось загрузить тест. Проверьте, что все пять файлов находятся в одной папке, и откройте страницу заново.";
  document.getElementById("load-error").hidden = false;
  console.error(error);
}
