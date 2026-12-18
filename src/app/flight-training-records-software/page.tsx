import TopicPage, { topicMetadata } from "@/components/TopicPage";
import { topicBySlug } from "@/lib/landing/topics";

const t = topicBySlug("flight-training-records-software")!;
export const metadata = topicMetadata(t);

export default function Page() {
  return <TopicPage t={t} />;
}
