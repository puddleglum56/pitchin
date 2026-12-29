import {parentPort, workerData} from 'node:worker_threads'
import {openDatabase} from '../local.mjs'
import {claim} from '../store.mjs'

const {file, author, gate, now} = workerData
const db = openDatabase(file)
const ready = new Int32Array(gate)
Atomics.add(ready, 0, 1)
Atomics.notify(ready, 0)
Atomics.wait(ready, 0, 1, 5000)
const result = await claim(db, {scope:'race', number:1, author, login:'actor-' + author}, 10, now)
db.close()
parentPort.postMessage(result)
