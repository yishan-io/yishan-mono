import type { Task } from "@shared/contracts/generated/daemon";
import { useEffect, useMemo, useRef, useState } from "react";
import type { LocalTaskFilters } from "../../localTaskTypes";

export const TASK_HUB_PAGE_SIZE = 20;

/** Pages the Task Hub list and returns to page one when the filters or search text change. */
export function useTaskHubPagination(tasks: Task[], filters: LocalTaskFilters, searchQuery: string) {
  const [currentPage, setCurrentPage] = useState(1);
  const previousHubQueryRef = useRef({ filters, searchQuery });
  const pageCount = Math.ceil(tasks.length / TASK_HUB_PAGE_SIZE);
  const resolvedCurrentPage = Math.min(currentPage, Math.max(pageCount, 1));
  const paginatedTasks = useMemo(() => {
    const firstTaskIndex = (resolvedCurrentPage - 1) * TASK_HUB_PAGE_SIZE;
    return tasks.slice(firstTaskIndex, firstTaskIndex + TASK_HUB_PAGE_SIZE);
  }, [resolvedCurrentPage, tasks]);

  useEffect(() => {
    if (previousHubQueryRef.current.filters === filters && previousHubQueryRef.current.searchQuery === searchQuery)
      return;
    previousHubQueryRef.current = { filters, searchQuery };
    setCurrentPage(1);
  }, [filters, searchQuery]);

  useEffect(() => {
    setCurrentPage(resolvedCurrentPage);
  }, [resolvedCurrentPage]);

  return { paginatedTasks, pageCount, resolvedCurrentPage, setCurrentPage };
}
