// Shared setup for API integration tests: real (in-memory) MongoDB + the real app.
import mongoose from 'mongoose'
import request from 'supertest'
import { MongoMemoryServer } from 'mongodb-memory-server'
import type { Express } from 'express'

export const INVITE = 'INVITE-OK'

export async function startTestApp(): Promise<{ app: Express; stop: () => Promise<void> }> {
  const mongo = await MongoMemoryServer.create()
  Object.assign(process.env, {
    MONGO_URI: mongo.getUri('vocab-test'),
    JWT_ACCESS_SECRET: 'test-access',
    JWT_REFRESH_SECRET: 'test-refresh',
    TEACHER_INVITE_CODE: INVITE,
  })
  await mongoose.connect(mongo.getUri('vocab-test'))
  const { createApp } = await import('../app.js')
  const { User } = await import('../models/User.js')
  const { ClassModel } = await import('../models/Class.js')
  await User.init()
  await ClassModel.init()
  return {
    app: createApp('http://localhost:5174'),
    stop: async () => { await mongoose.disconnect(); await mongo.stop() },
  }
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` })

export async function signUpTeacher(app: Express, email: string, name = 'Cô Lan') {
  const res = await request(app).post('/api/auth/teachers').send({ name, email, password: 'matkhau123', inviteCode: INVITE })
  if (res.status !== 201) throw new Error(`teacher sign-up failed: ${res.status} ${JSON.stringify(res.body)}`)
  return res.body.data as { accessToken: string; user: { id: string } }
}

export async function createClass(app: Express, token: string, name: string) {
  const res = await request(app).post('/api/classes').set(bearer(token)).send({ name })
  return res.body.data as { id: string; joinCode: string }
}

/** A parent opens the child's account (username + password for the tests), then the child logs in. */
export async function signUpStudent(app: Express, joinCode: string, username: string, name = username) {
  const res = await request(app).post('/api/auth/family-signups').send({
    joinCode, childName: name,
    picture: 'meo-muop', username, password: '123456', sameNameOk: true,
  })
  if (res.status !== 201) throw new Error(`student sign-up failed: ${res.status} ${JSON.stringify(res.body)}`)
  const login = await request(app).post('/api/auth/sessions').send({ identifier: username, password: '123456' })
  if (login.status !== 200) throw new Error(`student login failed: ${login.status}`)
  return login.body.data as { accessToken: string; user: { id: string } }
}
