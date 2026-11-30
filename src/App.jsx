
import { useEffect, useMemo, useState } from 'react'
import {
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  useDraggable,
  useDroppable,
} from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'
import { supabase } from './supabaseClient'
import './App.css'

const columns = [
  { id: 'todo', title: 'To Do', color: '#8b92a5' },
  { id: 'in_progress', title: 'In Progress', color: '#6366f1' },
  { id: 'in_review', title: 'In Review', color: '#f59e0b' },
  { id: 'done', title: 'Done', color: '#10b981' },
]

const emptyForm = {
  title: '',
  description: '',
  priority: 'normal',
  due_date: '',
}

function today() {
  const d = new Date()
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}

function isOverdue(task) {
  return Boolean(
    task.due_date &&
    task.due_date < today() &&
    task.status !== 'done'
  )
}

function formatDate(date) {
  if (!date) return ''
  return new Date(`${date}T12:00:00`).toLocaleDateString(
    'en-US',
    { month: 'short', day: 'numeric', year: 'numeric' }
  )
}

function DraggableTask({ task, disabled, onEdit }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    isDragging,
  } = useDraggable({
    id: task.id,
    disabled,
  })

  return (
    <article
      ref={setNodeRef}
      className="task-card"
      style={{
        transform: CSS.Translate.toString(transform),
        opacity: isDragging ? 0.45 : 1,
      }}
    >
      <div className="task-card-top">
        <span
          className={`priority priority-${task.priority || 'normal'}`}
        >
          {task.priority || 'normal'}
        </span>

        <button
          type="button"
          onClick={() => onEdit(task)}
          disabled={disabled}
          style={{
            background: '#eeecff',
            color: '#5748dc',
            border: '1px solid #dcd7ff',
            borderRadius: '8px',
            padding: '7px 12px',
            fontSize: '12px',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          ✎ Edit
        </button>
      </div>

      <h3>{task.title}</h3>

      {task.description && (
        <p className="task-description">
          {task.description}
        </p>
      )}

      <div className="task-card-footer">
        <span className={isOverdue(task) ? 'due overdue' : 'due'}>
          {task.due_date
            ? `${formatDate(task.due_date)}${isOverdue(task) ? ' · Overdue' : ''}`
            : 'No due date'}
        </span>

        <button
          type="button"
          className="drag-handle-button"
          {...listeners}
          {...attributes}
          disabled={disabled}
          aria-label={`Drag ${task.title}`}
        >
          ⠿
        </button>
      </div>
    </article>
  )
}

function DroppableColumn({ column, tasks, disabled, onEdit }) {
  const { setNodeRef, isOver } = useDroppable({
    id: column.id,
    disabled,
  })

  return (
    <section
      ref={setNodeRef}
      className={`column ${isOver ? 'column-over' : ''}`}
    >
      <div className="column-heading">
        <span
          className="column-dot"
          style={{ background: column.color }}
        />
        <h2>{column.title}</h2>
        <span className="task-count">{tasks.length}</span>
      </div>

      <div className="column-content">
        {tasks.length === 0 ? (
          <div className="empty-state">
            <span>◇</span>
            <p>No tasks here</p>
            <small>Drag a task into this column</small>
          </div>
        ) : (
          tasks.map((task) => (
            <DraggableTask
              key={task.id}
              task={task}
              disabled={disabled}
              onEdit={onEdit}
            />
          ))
        )}
      </div>
    </section>
  )
}

function App() {
  const [tasks, setTasks] = useState([])
  const [user, setUser] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [showForm, setShowForm] = useState(false)
  const [selectedTask, setSelectedTask] = useState(null)
  const [editForm, setEditForm] = useState(emptyForm)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [movingTaskId, setMovingTaskId] = useState(null)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [priorityFilter, setPriorityFilter] = useState('all')

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  )

  useEffect(() => {
    let active = true

    async function initialize() {
      try {
        setLoading(true)
        setError('')

        const { data: sessionData, error: sessionError } =
          await supabase.auth.getSession()

        if (sessionError) throw sessionError

        let currentUser = sessionData.session?.user

        if (!currentUser) {
          const { data, error: authError } =
            await supabase.auth.signInAnonymously()

          if (authError) throw authError
          currentUser = data.user
        }

        if (!currentUser) {
          throw new Error('Unable to create a guest session.')
        }

        const { data, error: fetchError } = await supabase
          .from('tasks')
          .select('*')
          .eq('user_id', currentUser.id)
          .order('created_at', { ascending: false })

        if (fetchError) throw fetchError

        if (active) {
          setUser(currentUser)
          setTasks(data ?? [])
        }
      } catch (err) {
        if (active) {
          setError(err.message || 'Unable to load tasks.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    initialize()

    return () => {
      active = false
    }
  }, [])

  const filteredTasks = useMemo(() => {
    const query = search.trim().toLowerCase()

    return tasks.filter((task) => {
      const matchesSearch =
        task.title.toLowerCase().includes(query) ||
        (task.description || '').toLowerCase().includes(query)

      const matchesPriority =
        priorityFilter === 'all' ||
        (task.priority || 'normal') === priorityFilter

      return matchesSearch && matchesPriority
    })
  }, [tasks, search, priorityFilter])

  const stats = {
    total: tasks.length,
    completed: tasks.filter((task) => task.status === 'done').length,
    active: tasks.filter((task) => task.status !== 'done').length,
    overdue: tasks.filter(isOverdue).length,
  }

  function openEdit(task) {
    setError('')
    setSelectedTask(task)
    setEditForm({
      title: task.title,
      description: task.description || '',
      priority: task.priority || 'normal',
      due_date: task.due_date || '',
    })
  }

  async function addTask(event) {
    event.preventDefault()
    if (!form.title.trim() || !user || saving) return

    setSaving(true)
    setError('')

    try {
      const { data, error: insertError } = await supabase
        .from('tasks')
        .insert({
          title: form.title.trim(),
          description: form.description.trim() || null,
          priority: form.priority,
          due_date: form.due_date || null,
          status: 'todo',
          user_id: user.id,
        })
        .select()
        .single()

      if (insertError) throw insertError

      setTasks((current) => [data, ...current])
      setForm(emptyForm)
      setShowForm(false)
      setSearch('')
      setPriorityFilter('all')
    } catch (err) {
      setError(err.message || 'Unable to create task.')
    } finally {
      setSaving(false)
    }
  }

  async function saveTask(event) {
    event.preventDefault()

    if (!selectedTask || !user || !editForm.title.trim() || saving) {
      return
    }

    setSaving(true)
    setError('')

    try {
      const { data, error: updateError } = await supabase
        .from('tasks')
        .update({
          title: editForm.title.trim(),
          description: editForm.description.trim() || null,
          priority: editForm.priority,
          due_date: editForm.due_date || null,
        })
        .eq('id', selectedTask.id)
        .eq('user_id', user.id)
        .select()
        .single()

      if (updateError) throw updateError

      setTasks((current) =>
        current.map((task) =>
          task.id === data.id ? data : task
        )
      )

      setSelectedTask(null)
    } catch (err) {
      setError(err.message || 'Unable to update task.')
    } finally {
      setSaving(false)
    }
  }

  async function deleteTask() {
    if (!selectedTask || !user || saving) return

    const confirmed = window.confirm(
      `Delete "${selectedTask.title}"? This cannot be undone.`
    )

    if (!confirmed) return

    setSaving(true)
    setError('')

    try {
      const { data, error: deleteError } = await supabase
        .from('tasks')
        .delete()
        .eq('id', selectedTask.id)
        .eq('user_id', user.id)
        .select('id')
        .single()

      if (deleteError) throw deleteError

      setTasks((current) =>
        current.filter((task) => task.id !== data.id)
      )

      setSelectedTask(null)
    } catch (err) {
      setError(err.message || 'Unable to delete task.')
    } finally {
      setSaving(false)
    }
  }

  async function handleDragEnd(event) {
    const { active, over } = event

    if (!over || !user || movingTaskId) return

    const taskId = active.id
    const newStatus = over.id

    if (!columns.some((column) => column.id === newStatus)) return

    const task = tasks.find((item) => item.id === taskId)
    if (!task || task.status === newStatus) return

    setMovingTaskId(taskId)
    setError('')

    try {
      const { data, error: updateError } = await supabase
        .from('tasks')
        .update({ status: newStatus })
        .eq('id', taskId)
        .eq('user_id', user.id)
        .select()
        .single()

      if (updateError) throw updateError

      setTasks((current) =>
        current.map((item) =>
          item.id === taskId ? data : item
        )
      )
    } catch (err) {
      setError(err.message || 'Unable to move task.')
    } finally {
      setMovingTaskId(null)
    }
  }

  return (
    <div className="app">
      <header className="header">
        <div className="brand">
          <span className="brand-icon">◆</span>
          <span>TaskFlow</span>
        </div>
        <span className="workspace">My Workspace</span>
      </header>

      <main className="main">
        <div className="page-heading">
          <div>
            <p className="eyebrow">WORKSPACE / PROJECTS</p>
            <h1>Project Board</h1>
            <p className="subtitle">
              Plan, prioritize, and track work in one place.
            </p>
          </div>

          <button
            className="primary-button"
            onClick={() => setShowForm(true)}
            disabled={loading || !user}
          >
            + New Task
          </button>
        </div>

        {error && (
          <div role="alert" className="error-message">
            {error}
          </div>
        )}

        {loading ? (
          <p role="status">Loading your workspace...</p>
        ) : (
          <>
            <div className="stats-grid">
              {[
                ['Total Tasks', stats.total],
                ['Active Tasks', stats.active],
                ['Completed', stats.completed],
                ['Overdue', stats.overdue],
              ].map(([label, value]) => (
                <div className="stat-card" key={label}>
                  <span>{label}</span>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>

            {showForm && (
              <form className="task-form" onSubmit={addTask}>
                <h2>Create a new task</h2>

                <label htmlFor="new-title">Task title</label>
                <input
                  id="new-title"
                  autoFocus
                  required
                  maxLength={150}
                  value={form.title}
                  onChange={(e) =>
                    setForm({ ...form, title: e.target.value })
                  }
                />

                <label htmlFor="new-description">Description</label>
                <textarea
                  id="new-description"
                  rows={3}
                  value={form.description}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
                />

                <div className="form-row">
                  <div>
                    <label htmlFor="new-priority">Priority</label>
                    <select
                      id="new-priority"
                      value={form.priority}
                      onChange={(e) =>
                        setForm({ ...form, priority: e.target.value })
                      }
                    >
                      <option value="low">Low</option>
                      <option value="normal">Normal</option>
                      <option value="high">High</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="new-date">Due date</label>
                    <input
                      id="new-date"
                      type="date"
                      value={form.due_date}
                      onChange={(e) =>
                        setForm({ ...form, due_date: e.target.value })
                      }
                    />
                  </div>
                </div>

                <div className="form-actions">
                  <button
                    type="submit"
                    className="primary-button"
                    disabled={saving}
                  >
                    {saving ? 'Saving...' : 'Create Task'}
                  </button>

                  <button
                    type="button"
                    className="secondary-button"
                    disabled={saving}
                    onClick={() => setShowForm(false)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className="board-toolbar">
              <input
                type="search"
                placeholder="Search tasks..."
                aria-label="Search tasks"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />

              <select
                aria-label="Filter by priority"
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
              >
                <option value="all">All Priorities</option>
                <option value="high">High Priority</option>
                <option value="normal">Normal Priority</option>
                <option value="low">Low Priority</option>
              </select>

              <span className="results-count">
                {filteredTasks.length} tasks shown
              </span>
            </div>

            <DndContext
              sensors={sensors}
              onDragEnd={handleDragEnd}
            >
              <div className="board">
                {columns.map((column) => (
                  <DroppableColumn
                    key={column.id}
                    column={column}
                    tasks={filteredTasks.filter(
                      (task) => task.status === column.id
                    )}
                    disabled={Boolean(movingTaskId)}
                    onEdit={openEdit}
                  />
                ))}
              </div>
            </DndContext>
          </>
        )}
      </main>

      {selectedTask && (
        <div
          className="task-modal-backdrop"
          onClick={() => {
            if (!saving) setSelectedTask(null)
          }}
        >
          <section
            className="task-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Edit task"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="task-modal-header">
              <h2>Task Details</h2>

              <button
                type="button"
                className="task-modal-close"
                disabled={saving}
                onClick={() => setSelectedTask(null)}
                aria-label="Close task details"
              >
                ×
              </button>
            </div>

            <form
              onSubmit={saveTask}
              className="task-form task-edit-form"
            >
              <label htmlFor="edit-title">Task title</label>
              <input
                id="edit-title"
                required
                maxLength={150}
                value={editForm.title}
                onChange={(e) =>
                  setEditForm({
                    ...editForm,
                    title: e.target.value,
                  })
                }
              />

              <label htmlFor="edit-description">Description</label>
              <textarea
                id="edit-description"
                rows={4}
                value={editForm.description}
                onChange={(e) =>
                  setEditForm({
                    ...editForm,
                    description: e.target.value,
                  })
                }
              />

              <div className="form-row">
                <div>
                  <label htmlFor="edit-priority">Priority</label>
                  <select
                    id="edit-priority"
                    value={editForm.priority}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        priority: e.target.value,
                      })
                    }
                  >
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="edit-date">Due date</label>
                  <input
                    id="edit-date"
                    type="date"
                    value={editForm.due_date}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        due_date: e.target.value,
                      })
                    }
                  />
                </div>
              </div>

              {error && (
                <div role="alert" className="error-message">
                  {error}
                </div>
              )}

              <div className="task-modal-actions">
                <button
                  type="submit"
                  className="primary-button"
                  disabled={saving}
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>

                <button
                  type="button"
                  className="delete-task-button"
                  disabled={saving}
                  onClick={deleteTask}
                >
                  Delete Task
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}

export default App
