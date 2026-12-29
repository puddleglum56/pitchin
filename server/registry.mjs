import pitchin from '../project/board.json' with {type:'json'}
import {validateBoard} from '../lib/protocol.mjs'

// Approval is a code review. Neither a user URL nor GitHub issue text can
// create projects, change task scope or opt a repository into reservations.
export function registry(boards) {
  const projects = new Map()
  const repositories = new Set()
  for (const [id, board] of Object.entries(boards)) {
    const {name, repository, url, tasks} = validateBoard(board)
    const repo = repository.toLowerCase()
    if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(id) || !name?.trim() ||
        repositories.has(repo) || /\/(?:\.|\.\.)$/.test(repo) || tasks.length > 100) {
      throw new Error('Invalid or duplicate registry project.')
    }
    repositories.add(repo)
    // A slug reassigned to a new repository must never inherit its sessions.
    projects.set(id, {project:{id, name, repository, url}, tasks, scope:id + ':' + repo})
  }
  return projects
}

export const approved = registry({pitchin})
