import { Tab, Tabs } from "@mui/material";
import type { UIQuestion } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { LuCircle, LuCircleCheck } from "react-icons/lu";

type Props = {
  questions: UIQuestion[];
  current: number;
  isAnswered: (index: number) => boolean;
  onShow: (index: number) => void;
};

/** The questions of a set by their headers, each marked once it is answered. Arrow keys move between them. */
export function QuestionTabs({ questions, current, isAnswered, onShow }: Props) {
  const { t } = useTranslation();

  return (
    <Tabs
      value={current}
      onChange={(_event, index: number) => onShow(index)}
      selectionFollowsFocus
      variant="scrollable"
      scrollButtons="auto"
      aria-label={t("agentChat.askUser.prompt.questions")}
      sx={{ minHeight: 32, borderBottom: 1, borderColor: "divider" }}
    >
      {questions.map((question, index) => {
        const header = question.context || t("agentChat.askUser.prompt.questionNumber", { number: index + 1 });
        const answered = isAnswered(index);
        return (
          <Tab
            key={question.text}
            value={index}
            label={header}
            icon={answered ? <LuCircleCheck size={12} /> : <LuCircle size={12} />}
            iconPosition="start"
            aria-label={t(`agentChat.askUser.prompt.${answered ? "answeredTab" : "unansweredTab"}`, { header })}
            sx={{
              minHeight: 32,
              minWidth: 0,
              px: 1,
              py: 0.5,
              textTransform: "none",
              typography: "body2",
              "& > .MuiTab-icon": { mr: 0.5 },
            }}
          />
        );
      })}
    </Tabs>
  );
}
