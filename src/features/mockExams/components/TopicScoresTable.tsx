import { Link } from "react-router";
import type { MyTopicScore } from "@/api/mockExams";
import { Badge } from "@/components/ui/Badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";

interface TopicScoresTableProps {
  /** Weakest first, as the server sends them. */
  topics: MyTopicScore[];
  /** Marks struggling topics and links each to its failed questions. Left out for a single attempt. */
  failedPath?: (topicId: string) => string;
}

export function TopicScoresTable({ topics, failedPath }: TopicScoresTableProps) {
  return (
    <Table>
      <TableHead>
        <TableRow>
          <TableHeaderCell>Topic</TableHeaderCell>
          <TableHeaderCell numeric>Correct</TableHeaderCell>
          <TableHeaderCell numeric>Questions</TableHeaderCell>
          <TableHeaderCell numeric>Score</TableHeaderCell>
          {failedPath && <TableHeaderCell>Practise</TableHeaderCell>}
        </TableRow>
      </TableHead>
      <TableBody>
        {topics.map((topic) => {
          const name = topic.name ?? "Other";
          return (
            <TableRow key={topic.topicId ?? "other"}>
              <TableCell label="Topic">
                <span className="inline-flex flex-wrap items-center gap-2 break-words">
                  {name}
                  {failedPath && topic.struggling && <Badge variant="danger">Struggling</Badge>}
                </span>
              </TableCell>
              <TableCell label="Correct" numeric>
                {topic.correct}
              </TableCell>
              <TableCell label="Questions" numeric>
                {topic.total}
              </TableCell>
              <TableCell label="Score" numeric>
                {topic.percent}%
              </TableCell>
              {failedPath && (
                <TableCell label="Practise">
                  {topic.struggling && topic.topicId ? (
                    <Link
                      to={failedPath(topic.topicId)}
                      aria-label={`See failed ${name} questions`}
                      className="font-medium text-brand-700 hover:underline"
                    >
                      See failed questions
                    </Link>
                  ) : (
                    "–"
                  )}
                </TableCell>
              )}
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
