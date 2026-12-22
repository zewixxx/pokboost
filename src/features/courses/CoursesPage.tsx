import { Check, ChevronRight } from "lucide-react";
import type { PageRoute } from "../../app/App";
import { Page } from "../../app/Page";
import { href } from "../../app/router";
import { LESSONS, lessonById, MODULES } from "../../core/courses";
import { useTraining } from "../../data/personal";
import { useSettings } from "../../data/settings";
import { LinkButton } from "../../ui/Button";
import { cx } from "../../ui/cx";
import { Badge, Card, Progress } from "../../ui/Layout";
import { suggestedLesson } from "../home/programme";
import { LessonView } from "./LessonView";

export default function CoursesPage({ route }: PageRoute) {
  const memory = useTraining();
  const settings = useSettings();
  const lesson = route.segments[1] ? lessonById(route.segments[1]) : undefined;
  if (lesson) return <LessonView key={lesson.id} lesson={lesson} />;

  const done = LESSONS.filter((item) => memory.lessons[item.id]).length;
  const next = suggestedLesson(memory, settings.level, settings.game);
  return (
    <Page
      title="Cours"
      lead={`${LESSONS.length} leçons courtes, des règles jusqu'à la carrière. Chacune finit par un petit quiz et, souvent, un exercice.`}
      actions={next && <LinkButton to={`cours/${next.id}`} variant="boost">{done ? "Continuer" : "Commencer"}</LinkButton>}
    >
      <div className="row row--nowrap">
        <div className="grow">
          <Progress value={done} max={LESSONS.length} label="Leçons terminées" />
        </div>
        <span className="small muted num">
          {done} / {LESSONS.length}
        </span>
      </div>
      <div className="modules">
        {MODULES.map((module) => {
          const finished = module.lessons.filter((item) => memory.lessons[item.id]).length;
          return (
            <Card
              key={module.id}
              title={module.title}
              note={module.description}
              action={<Badge tone={finished === module.lessons.length ? "pos" : "neutral"}>{finished === module.lessons.length ? "Terminé" : module.level}</Badge>}
            >
              <ul className="lessons">
                {module.lessons.map((item) => {
                  const record = memory.lessons[item.id];
                  return (
                    <li key={item.id}>
                      <a className={cx("lessons__item", item === next && "lessons__item--next")} href={href(`cours/${item.id}`)}>
                        <span className={cx("lessons__mark", record && "lessons__mark--done")} aria-label={record ? "Terminée" : "À faire"} role="img">
                          {record && <Check size={13} aria-hidden />}
                        </span>
                        <span className="grow">{item.title}</span>
                        <span className="tiny muted">{item.minutes} min</span>
                        <ChevronRight size={15} className="muted" aria-hidden />
                      </a>
                    </li>
                  );
                })}
              </ul>
            </Card>
          );
        })}
      </div>
    </Page>
  );
}
