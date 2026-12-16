import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, concat, defer, of, tap } from 'rxjs';
import { AuthService } from './auth.service';
import { API_BASE_URL } from '../api-config';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private readonly BASE = API_BASE_URL;

  // In-memory stale-while-revalidate cache keyed by token+endpoint
  private cache = new Map<string, { data: any; ts: number }>();
  private readonly FRESH_MS = 3000;

  private cacheKey(key: string): string {
    const token = this.auth.getToken() || 'anon';
    return `${token.slice(-12)}:${key}`;
  }

  private cachedGet(key: string, url: string, params?: HttpParams): Observable<any> {
    return defer(() => {
      const fullKey = this.cacheKey(key);
      const entry = this.cache.get(fullKey);
      const now = Date.now();

      const network$ = this.http
        .get(url, { headers: this.auth.getAuthHeaders(), params })
        .pipe(tap((res) => this.cache.set(fullKey, { data: res, ts: Date.now() })));

      if (entry) {
        // Return cached data immediately so page transitions have 0ms spinner flash;
        // refresh silently in background if older than FRESH_MS.
        if (now - entry.ts < this.FRESH_MS) {
          return of(entry.data);
        }
        return concat(of(entry.data), network$);
      }
      return network$;
    });
  }

  invalidateCache(prefix?: string): void {
    if (!prefix) {
      this.cache.clear();
      return;
    }
    for (const k of this.cache.keys()) {
      if (k.includes(`:${prefix}`)) {
        this.cache.delete(k);
      }
    }
  }

  // Learner Endpoints
  getDashboard(): Observable<any> {
    return this.cachedGet('dashboard', `${this.BASE}/learner/dashboard`);
  }

  getLearningPath(): Observable<any> {
    return this.cachedGet('learning-path', `${this.BASE}/learner/learning-path`);
  }

  getLessons(): Observable<any> {
    return this.cachedGet('lessons', `${this.BASE}/learner/lessons`);
  }

  getLessonDetail(id: number): Observable<any> {
    return this.cachedGet(`lesson:${id}`, `${this.BASE}/learner/lessons/${id}`);
  }

  completeLessonReading(id: number): Observable<any> {
    return this.http
      .post(`${this.BASE}/learner/lessons/${id}/complete-reading`, {}, { headers: this.auth.getAuthHeaders() })
      .pipe(tap(() => this.invalidateCache()));
  }

  getKnowledge(): Observable<any> {
    return this.cachedGet('knowledge', `${this.BASE}/learner/knowledge`);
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

  /** Course Post-test (same layout as the Pre-test: 4 chapters x 10 questions) */
  startFinalTest(): Observable<any> {
    return this.http.post(`${this.BASE}/quiz/final-test/start`, {}, { headers: this.auth.getAuthHeaders() });
  }

  submitSessionAnswer(sessionId: number, questionId: number, selectedOption: string): Observable<any> {
    return this.http.post(
      `${this.BASE}/quiz/sessions/${sessionId}/answer`,
      { questionId, selectedOption },
      { headers: this.auth.getAuthHeaders() }
    );
  }

  completeQuizSession(sessionId: number): Observable<any> {
    return this.http
      .post(
        `${this.BASE}/quiz/sessions/${sessionId}/complete`,
        {},
        { headers: this.auth.getAuthHeaders() }
      )
      .pipe(tap(() => this.invalidateCache()));
  }

  getQuestionBank(filters: { search?: string; tagId?: number; difficulty?: string; lessonId?: number }): Observable<any> {
    let params = new HttpParams();
    if (filters.search) params = params.set('search', filters.search);
    if (filters.tagId) params = params.set('tagId', String(filters.tagId));
    if (filters.difficulty) params = params.set('difficulty', filters.difficulty);
    if (filters.lessonId) params = params.set('lessonId', String(filters.lessonId));

    const key = `question-bank:${params.toString()}`;
    return this.cachedGet(key, `${this.BASE}/quiz/question-bank`, params);
  }

  submitQuestionBankAnswer(questionId: number, selectedOption: string): Observable<any> {
    return this.http
      .post(
        `${this.BASE}/quiz/question-bank/${questionId}/submit`,
        { selectedOption },
        { headers: this.auth.getAuthHeaders() }
      )
      .pipe(tap(() => this.invalidateCache()));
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
    return this.cachedGet('admin-overview', `${this.BASE}/admin/overview`);
  }

  getAdminLessons(): Observable<any> {
    return this.cachedGet('admin-lessons', `${this.BASE}/admin/lessons`);
  }

  createAdminLesson(payload: any): Observable<any> {
    return this.http
      .post(`${this.BASE}/admin/lessons`, payload, { headers: this.auth.getAuthHeaders() })
      .pipe(tap(() => this.invalidateCache()));
  }

  updateAdminLesson(id: number, payload: any): Observable<any> {
    return this.http
      .put(`${this.BASE}/admin/lessons/${id}`, payload, { headers: this.auth.getAuthHeaders() })
      .pipe(tap(() => this.invalidateCache()));
  }

  deleteAdminLesson(id: number): Observable<any> {
    return this.http
      .delete(`${this.BASE}/admin/lessons/${id}`, { headers: this.auth.getAuthHeaders() })
      .pipe(tap(() => this.invalidateCache()));
  }

  getAdminTags(): Observable<any> {
    return this.cachedGet('admin-tags', `${this.BASE}/admin/tags`);
  }

  createAdminTag(payload: any): Observable<any> {
    return this.http
      .post(`${this.BASE}/admin/tags`, payload, { headers: this.auth.getAuthHeaders() })
      .pipe(tap(() => this.invalidateCache()));
  }

  deleteAdminTag(id: number): Observable<any> {
    return this.http
      .delete(`${this.BASE}/admin/tags/${id}`, { headers: this.auth.getAuthHeaders() })
      .pipe(tap(() => this.invalidateCache()));
  }

  getAdminQuestions(filters: any = {}): Observable<any> {
    let params = new HttpParams();
    if (filters.lessonId) params = params.set('lessonId', String(filters.lessonId));
    if (filters.tagId) params = params.set('tagId', String(filters.tagId));
    if (filters.difficulty) params = params.set('difficulty', filters.difficulty);
    if (filters.search) params = params.set('search', filters.search);

    const key = `admin-questions:${params.toString()}`;
    return this.cachedGet(key, `${this.BASE}/admin/questions`, params);
  }

  createAdminQuestion(payload: any): Observable<any> {
    return this.http
      .post(`${this.BASE}/admin/questions`, payload, { headers: this.auth.getAuthHeaders() })
      .pipe(tap(() => this.invalidateCache()));
  }

  updateAdminQuestion(id: number, payload: any): Observable<any> {
    return this.http
      .put(`${this.BASE}/admin/questions/${id}`, payload, { headers: this.auth.getAuthHeaders() })
      .pipe(tap(() => this.invalidateCache()));
  }

  deleteAdminQuestion(id: number): Observable<any> {
    return this.http
      .delete(`${this.BASE}/admin/questions/${id}`, { headers: this.auth.getAuthHeaders() })
      .pipe(tap(() => this.invalidateCache()));
  }
}
