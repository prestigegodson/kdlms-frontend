import type { PartFeedback, RenderImage } from "@/features/takeHomeQuizzes/interactions/types";
import type { PartsResponse } from "./parts";

export interface AuthorProps<C> {
  value: C;
  onChange(config: C): void;
  disabled: boolean;
  idPrefix: string;
}

export interface PlayerProps<P> {
  config: P;
  value: PartsResponse | null;
  onChange(response: PartsResponse): void;
  disabled: boolean;
  renderImage?: RenderImage;
}

export interface ReviewProps<C> {
  config: C;
  response: PartsResponse | null;
  parts: PartFeedback[];
  renderImage?: RenderImage;
  perspective: "staff" | "self";
}
