import { RichContent } from "@/components/richText/RichContent";
import { PartReviewList } from "../shared/PartReviewList";
import type { ReviewProps } from "../shared/types";
import type { OptionGroup, PickFromGroupsConfig } from "./config";

export function PickFromGroupsReview({
  config,
  response,
  parts,
  renderImage,
  perspective,
}: ReviewProps<PickFromGroupsConfig>) {
  const correct = new Set(parts.filter((part) => part.correct).map((part) => part.partId));

  function optionLabel(group: OptionGroup, optionId: string | null | undefined) {
    const option = group.options.find(({ id }) => id === optionId);
    if (!option) return null;
    return <RichContent html={option.label} renderImage={renderImage} className="inline-block" />;
  }

  return (
    <PartReviewList
      perspective={perspective}
      parts={config.groups.map((group) => ({
        id: group.id,
        name: <RichContent html={group.label} renderImage={renderImage} />,
        correct: correct.has(group.id),
        given: optionLabel(group, response?.parts[group.id]),
        expected: optionLabel(group, group.correctOptionId),
      }))}
    />
  );
}
