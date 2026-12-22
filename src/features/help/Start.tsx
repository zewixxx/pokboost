import { BookOpen, Dumbbell, FileUp, ShieldCheck, Spade, TrendingDown } from "lucide-react";
import { href } from "../../app/router";
import { Alert, Card, Tile } from "../../ui/Layout";

const STEPS = [
  { icon: BookOpen, title: "Pose les bases", text: "40 leçons courtes, des règles au métier de joueur, chacune avec son quiz.", to: "cours" },
  { icon: Dumbbell, title: "Entraîne-toi un peu chaque jour", text: "Les questions ratées reviennent, les réussies s'espacent. Dix minutes suffisent.", to: "entrainement" },
  { icon: Spade, title: "Joue contre l'ordinateur", text: "Cash game, Sit & Go, Expresso ou duel, avec un commentaire après chaque décision.", to: "jouer" },
  { icon: FileUp, title: "Importe tes vraies parties", text: "Winamax, PokerStars, PMU, Betclic, Unibet et d'autres : chaque décision reçoit un verdict.", to: "importer" },
  { icon: TrendingDown, title: "Corrige ce qui te coûte le plus", text: "Tes fuites sont classées par urgence, avec un plan pour chacune. Tu peux aussi rejouer tes propres erreurs, sans la réponse.", to: "stats/fuites" },
];

const QUESTIONS: { question: string; answer: React.ReactNode }[] = [
  {
    question: "Est-ce vraiment gratuit ?",
    answer: "Oui, en entier : pas d'abonnement, pas de compte, pas de publicité, pas de fonction réservée.",
  },
  {
    question: "Puis-je m'en servir pendant que je joue ?",
    answer:
      "Non. Les rooms interdisent toute aide pendant une partie, solveur et tableaux compris, et ferment les comptes des tricheurs. Pokboost sert à progresser avant et après : il ne lit ni tes tables ni ton écran.",
  },
  {
    question: "À quoi sert la barre Boost ?",
    answer:
      "À avoir une réponse sans chercher le bon écran. Ouvre-la avec Ctrl + K ou « Demander », puis écris comme tu parles : « as roi contre dames », « pot 30 mise 15 », « K8s 10 bb petite blinde ». Elle trouve aussi les écrans, les leçons, les mots du poker et les réglages. Tout est calculé sur ton appareil.",
  },
  {
    question: "Que veulent dire les trois carreaux ?",
    answer:
      "Ton programme du jour a trois étapes : un échauffement, une leçon, un peu de pratique. Chaque étape finie allume un carreau, et l'emblème chauffe à mesure que tu approches de ton objectif. Le lendemain, tout repart à froid.",
  },
  {
    question: "Où vont mes mains ?",
    answer: "Nulle part. Elles sont lues, analysées et gardées sur cet appareil. L'application n'a ni serveur, ni mesure d'audience.",
  },
  {
    question: "Comment passer d'un appareil à l'autre ?",
    answer: (
      <>
        Crée une sauvegarde dans{" "}
        <a className="link" href={href("reglages/donnees")}>
          Réglages → Données
        </a>
        , envoie-toi le fichier, puis restaure-le sur l'autre appareil. Rien n'est compté deux fois.
      </>
    ),
  },
  {
    question: "Pourquoi certaines mains sont-elles écartées ?",
    answer: "L'application lit le Texas Hold'em No Limit. L'Omaha et les autres variantes, les mains coupées et celles que tu as seulement regardées sont laissées de côté. Le compte rendu d'import dit laquelle et pourquoi.",
  },
  {
    question: "Un chiffre me paraît faux, que faire ?",
    answer: (
      <>
        Lance{" "}
        <a className="link" href={href("reglages/diagnostic")}>
          le diagnostic
        </a>
        . Il relit tes mains, refait les comptes et propose une réparation. La page{" "}
        <a className="link" href={href("aide/methode")}>
          Méthode et limites
        </a>{" "}
        explique aussi ce qui est calculé et ce qui est estimé.
      </>
    ),
  },
];

export function Start() {
  return (
    <>
      <div className="stack" style={{ "--gap": "var(--s3)" } as React.CSSProperties}>
        {STEPS.map((step) => (
          <Tile key={step.to} {...step} />
        ))}
      </div>
      <Card title="Questions fréquentes">
        <div className="faq">
          {QUESTIONS.map(({ question, answer }) => (
            <details key={question} className="faq__item">
              <summary>{question}</summary>
              <p className="soft">{answer}</p>
            </details>
          ))}
        </div>
      </Card>
      <Alert tone="info" title="Le poker reste un jeu d'argent">
        Interdit aux moins de 18 ans. Même un bon joueur passe par de longues pertes.{" "}
        <a className="link" href={href("aide/jeu-responsable")}>
          <ShieldCheck size={14} aria-hidden style={{ display: "inline", verticalAlign: "-2px" }} /> Garder le contrôle
        </a>
      </Alert>
    </>
  );
}
