import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private readonly BASE = 'http://localhost:3000/api';

  // Learner Endpoints
  getDashboard(): Observable<any> {
    return this.http.get(`${this.BASE}/learner/dashboard`, { headers: this.auth.getAuthHeaders() });
  }

  getLearningPath(): Observable<any> {
    return this.http.get(`${this.BASE}/learner/learning-path`, { headers: this.auth.getAuthHeaders() });
  }

  getLessons(): Observable<any> {
    return this.http.get(`${this.BASE}/learner/lessons`, { headers: this.auth.getAuthHeaders() });
  }

  getLessonDetail(id: number): Observable<any> {
    return this.http.get(`${this.BASE}/learner/lessons/${id}`, { headers: this.auth.getAuthHeaders() });
  }

  completeLessonReading(id: number): Observable<any> {
    return this.http.post(`${this.BASE}/learner/lessons/${id}/complete-reading`, {}, { headers: this.auth.getAuthHeaders() });
  }

  getKnowledge(): Observable<any> {
    return this.http.get(`${this.BASE}/learner/knowledge`, { headers: this.auth.getAuthHeaders() });
  }

  // Quiz & AI Endpoints
  startPretest(): Observable<any> {
    return this.http.post(`${this.BASE}/quiz/pretest/start`, {}, { headers: this.auth.getAuthHeaders() });
  }

  startExercise(lessonId: number, tagId?: number): Observable<any> {
    return this.http.post(`${this.BASE}/quiz/exercise/start`, { lessonId, tagId }, { headers: this.auth.getAuthHeaders() });
  }

  startPosttest(lessonId: number): Observable<any> {
    return this.http.post(`${this.BASE}/quiz/posttest/start`, { lessonId }, { headers: this.auth.getAuthHeaders() });
  }

  submitSessionAnswer(sessionId: number, questionId: number, selectedOption: string): Observable<any> {
    return this.http.post(
      `${this.BASE}/quiz/sessions/${sessionId}/answer`,
      { questionId, selectedOption },
      { headers: this.auth.getAuthHeaders() }
    );
  }

  completeQuizSession(sessionId: number): Observable<any> {
    return this.http.post(
      `${this.BASE}/quiz/sessions/${sessionId}/complete`,
      {},
      { headers: this.auth.getAuthHeaders() }
    );
  }

  getQuestionBank(filters: { search?: string; tagId?: number; difficulty?: string; lessonId?: number }): Observable<any> {
    let params = new HttpParams();
    if (filters.search) params = params.set('search', filters.search);
    if (filters.tagId) params = params.set('tagId', String(filters.tagId));
    if (filters.difficulty) params = params.set('difficulty', filters.difficulty);
    if (filters.lessonId) params = params.set('lessonId', String(filters.lessonId));

    return this.http.get(`${this.BASE}/quiz/question-bank`, {
      headers: this.auth.getAuthHeaders(),
      params,
    });
  }

  submitQuestionBankAnswer(questionId: number, selectedOption: string): Observable<any> {
    return this.http.post(
      `${this.BASE}/quiz/question-bank/${questionId}/submit`,
      { selectedOption },
      { headers: this.auth.getAuthHeaders() }
    );
  }

  requestAiHint(questionId: number, contextType = 'EXERCISE_HINT'): Observable<any> {
    return this.http.post(
      `${this.BASE}/quiz/ai-hint`,
      { questionId, contextType },
      { headers: this.auth.getAuthHeaders() }
    );
  }

  // Admin Endpoints
  getAdminOverview(): Observable<any> {
    return this.http.get(`${this.BASE}/admin/overview`, { headers: this.auth.getAuthHeaders() });
  }

  getAdminLessons(): Observable<any> {
    return this.http.get(`${this.BASE}/admin/lessons`, { headers: this.auth.getAuthHeaders() });
  }

  createAdminLesson(payload: any): Observable<any> {
    return this.http.post(`${this.BASE}/admin/lessons`, payload, { headers: this.auth.getAuthHeaders() });
  }

  updateAdminLesson(id: number, payload: any): Observable<any> {
    return this.http.put(`${this.BASE}/admin/lessons/${id}`, payload, { headers: this.auth.getAuthHeaders() });
  }

  deleteAdminLesson(id: number): Observable<any> {
    return this.http.delete(`${this.BASE}/admin/lessons/${id}`, { headers: this.auth.getAuthHeaders() });
  }

  getAdminTags(): Observable<any> {
    return this.http.get(`${this.BASE}/admin/tags`, { headers: this.auth.getAuthHeaders() });
  }

  createAdminTag(payload: any): Observable<any> {
    return this.http.post(`${this.BASE}/admin/tags`, payload, { headers: this.auth.getAuthHeaders() });
  }

  deleteAdminTag(id: number): Observable<any> {
    return this.http.delete(`${this.BASE}/admin/tags/${id}`, { headers: this.auth.getAuthHeaders() });
  }

  getAdminQuestions(filters: any = {}): Observable<any> {
    let params = new HttpParams();
    if (filters.lessonId) params = params.set('lessonId', String(filters.lessonId));
    if (filters.tagId) params = params.set('tagId', String(filters.tagId));
    if (filters.difficulty) params = params.set('difficulty', filters.difficulty);
    if (filters.search) params = params.set('search', filters.search);

    return this.http.get(`${this.BASE}/admin/questions`, {
      headers: this.auth.getAuthHeaders(),
      params,
    });
  }

  createAdminQuestion(payload: any): Observable<any> {
    return this.http.post(`${this.BASE}/admin/questions`, payload, { headers: this.auth.getAuthHeaders() });
  }

  updateAdminQuestion(id: number, payload: any): Observable<any> {
    return this.http.put(`${this.BASE}/admin/questions/${id}`, payload, { headers: this.auth.getAuthHeaders() });
  }

  deleteAdminQuestion(id: number): Observable<any> {
    return this.http.delete(`${this.BASE}/admin/questions/${id}`, { headers: this.auth.getAuthHeaders() });
  }
}
