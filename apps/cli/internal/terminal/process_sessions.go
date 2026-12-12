package terminal

import "context"

// SessionsOfProcesses returns the running ones of pids, each with the id of
// the terminal session it runs in, or "" when it runs outside every terminal.
func (m *Manager) SessionsOfProcesses(ctx context.Context, pids []int) (map[int]string, error) {
	processes, err := listProcesses(ctx)
	if err != nil {
		return nil, err
	}
	sessionByRoot := map[int]string{}
	roots := []int{}
	for _, s := range m.listRunningSessions(0, "") {
		sessionByRoot[s.cmd.Process.Pid] = s.id
		roots = append(roots, s.cmd.Process.Pid)
	}
	rootByPID := buildPIDToRootMap(roots, processes)
	alive := make(map[int]bool, len(processes))
	for _, process := range processes {
		alive[process.PID] = true
	}
	found := map[int]string{}
	for _, pid := range pids {
		if alive[pid] {
			found[pid] = sessionByRoot[rootByPID[pid]]
		}
	}
	return found, nil
}
