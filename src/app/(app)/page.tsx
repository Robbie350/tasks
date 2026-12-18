import { Board } from "@/components/board/board";
import { NewTaskDialog } from "@/components/board/new-task-dialog";
import { requireProfile } from "@/lib/auth";
import { getBoardData } from "@/lib/board";
import { canCreate } from "@/lib/rules";

export default async function BoardPage({ searchParams }: { searchParams: Promise<{ task?: string }> }) {
  const profile = await requireProfile();
  const { tasks, people, unreadTaskIds, labels, archivedCount, columns, bases } = await getBoardData();
  const openTaskId = (await searchParams).task;
  const me = { id: profile.id, role: profile.role };

  return (
    <main className="p-4 sm:p-6">
      <Board
        columns={columns}
        tasks={tasks}
        people={people}
        me={me}
        unreadTaskIds={unreadTaskIds}
        labels={labels}
        bases={bases}
        archivedCount={archivedCount}
        initialOpenId={openTaskId && tasks.some((x) => x.id === openTaskId) ? openTaskId : undefined}
        toolbarEnd={
          canCreate(me) ? <NewTaskDialog people={people} labels={labels} bases={bases} me={me} /> : null
        }
      />
    </main>
  );
}
