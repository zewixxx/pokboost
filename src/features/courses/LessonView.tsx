import { useState } from "react";
import { ArrowRight, Check, Dumbbell, RotateCcw, X } from "lucide-react";
import { Page } from "../../app/Page";
import { moduleOf, nextLesson, type Lesson } from "../../core/courses";
import { lessonDone, useTraining } from "../../data/personal";
import { Button, LinkButton } from "../../ui/Button";
import { cx } from "../../ui/cx";
import { plural } from "../../ui/format";
import { Alert, Badge, Card } from "../../ui/Layout";
import { RichText } from "../../ui/RichText";
import { LessonBlocks } from "./LessonBlocks";

function Quiz({ lesson }: { lesson: Lesson }) {
  const [answers, setAnswers] = useState<(number | null)[]>(() => lesson.quiz.map(() => null));
  const saved = useTraining().lessons[lesson.id];
  const finished = answers.every((answer) => answer !== null);
  const good = answers.filter((answer, i) => answer === lesson.quiz[i].answer).length;

  const answer = (question: number, choice: number) => {
    if (answers[question] !== null) return;
    const next = answers.map((value, i) => (i === question ? choice : value));
    setAnswers(next);
    if (next.every((value) => value !== null))
      lessonDone(lesson.id, Math.round((next.filter((value, i) => value === lesson.quiz[i].answer).length / next.length) * 100));
  };

  return (
    <Card title="Vérifie que c'est acquis" action={saved && !finished ? <Badge tone="pos" icon={Check}>Déjà fait : {saved.score} %</Badge> : undefined}>
      {lesson.quiz.map((item, q) => {
        const chosen = answers[q];
        return (
          <fieldset key={item.question} className="quiz">
            <legend>{item.question}</legend>
            <div className="stack" style={{ "--gap": "var(--s2)" } as React.CSSProperties}>
              {item.choices.map((choice, i) => {
                const right = chosen !== null && i === item.answer;
                const wrong = chosen === i && i !== item.answer;
                return (
                  <button
                    key={choice}
                    type="button"
                    className={cx("answer", right && "answer--good", wrong && "answer--bad")}
                    aria-pressed={chosen === i}
                    disabled={chosen !== null}
                    onClick={() => answer(q, i)}
                  >
                    <span className="grow">{choice}</span>
                    {right && <Check size={17} aria-label="Bonne réponse" />}
                    {wrong && <X size={17} aria-label="Mauvaise réponse" />}
                  </button>
                );
              })}
            </div>
            {chosen !== null && (
              <p className="small soft" role="status">
                {item.why}
              </p>
            )}
          </fieldset>
        );
      })}
      {finished && (
        <Alert tone={good === lesson.quiz.length ? "pos" : "info"} title={`${good} sur ${lesson.quiz.length}`} live action={good < lesson.quiz.length ? <Button size="sm" icon={RotateCcw} onClick={() => setAnswers(lesson.quiz.map(() => null))}>Refaire</Button> : undefined}>
          {good === lesson.quiz.length ? "Leçon validée." : "Relis les points marqués en rouge, puis réessaie."}
        </Alert>
      )}
    </Card>
  );
}

export function LessonView({ lesson }: { lesson: Lesson }) {
  const module = moduleOf(lesson.id);
  const next = nextLesson(lesson.id);
  return (
    <Page width="read" title={lesson.title} lead={lesson.goal} back={{ to: "cours", label: `Cours · ${module?.title ?? ""}` }}>
      <div className="row small muted">
        <span>{plural(lesson.minutes, "minute")}</span>
        <span>·</span>
        <span>{module?.level}</span>
      </div>
      <article className="lesson">
        <LessonBlocks blocks={lesson.blocks} />
      </article>
      <Card title="À retenir">
        <ul className="lesson__list">
          {lesson.keep.map((item) => (
            <li key={item}>
              <RichText text={item} />
            </li>
          ))}
        </ul>
      </Card>
      <Quiz lesson={lesson} />
      <nav className="row row--between" aria-label="Suite du cours">
        {lesson.practice ? (
          <LinkButton to={lesson.practice.to} icon={Dumbbell}>
            {lesson.practice.label}
          </LinkButton>
        ) : (
          <span />
        )}
        {next && (
          <LinkButton to={`cours/${next.id}`} variant="primary" iconEnd={ArrowRight}>
            {next.title}
          </LinkButton>
        )}
      </nav>
    </Page>
  );
}
