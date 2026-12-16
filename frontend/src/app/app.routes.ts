import { Routes } from '@angular/router';
import { Home } from './pages/home/home';
import { authGuard } from './core/guards/auth.guard';
import { LearnerLayoutComponent } from './pages/learner/layout/learner-layout.component';
import { LearnerDashboardComponent } from './pages/learner/dashboard/learner-dashboard.component';
import { QuizRunnerComponent } from './pages/learner/quiz/quiz-runner.component';
import { LearningPathComponent } from './pages/learner/learning-path/learning-path.component';
import { LessonListComponent } from './pages/learner/lessons/lesson-list/lesson-list.component';
import { LessonDetailComponent } from './pages/learner/lessons/lesson-detail/lesson-detail.component';
import { QuestionBankComponent } from './pages/learner/question-bank/question-bank.component';
import { KnowledgePageComponent } from './pages/learner/knowledge/knowledge-page.component';
import { ProfilePageComponent } from './pages/learner/profile/profile-page.component';
import { AdminLayoutComponent } from './pages/admin/layout/admin-layout.component';
import { AdminDashboardComponent } from './pages/admin/dashboard/admin-dashboard.component';
import { AdminLessonsComponent } from './pages/admin/lessons/admin-lessons.component';
import { AdminTagsComponent } from './pages/admin/tags/admin-tags.component';
import { AdminQuestionsComponent } from './pages/admin/questions/admin-questions.component';

export const routes: Routes = [
  {
    path: '',
    redirectTo: 'home',
    pathMatch: 'full'
  },
  {
    path: 'home',
    component: Home
  },
  {
    path: 'app',
    component: LearnerLayoutComponent,
    canActivate: [authGuard],
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      { path: 'dashboard', component: LearnerDashboardComponent },
      { path: 'pretest', component: QuizRunnerComponent, data: { mode: 'PRETEST' } },
      { path: 'exercise/:lessonId', component: QuizRunnerComponent, data: { mode: 'EXERCISE' } },
      { path: 'posttest/:lessonId', component: QuizRunnerComponent, data: { mode: 'POSTTEST' } },
      { path: 'final-test', component: QuizRunnerComponent, data: { mode: 'FINAL' } },
      { path: 'learning-path', component: LearningPathComponent },
      { path: 'lessons', component: LessonListComponent },
      { path: 'lessons/:id', component: LessonDetailComponent },
      { path: 'quiz/:mode/:lessonId', component: QuizRunnerComponent },
      { path: 'question-bank', component: QuestionBankComponent },
      { path: 'knowledge', component: KnowledgePageComponent },
      { path: 'profile', component: ProfilePageComponent },
    ]
  },
  {
    path: 'admin',
    component: AdminLayoutComponent,
    canActivate: [authGuard],
    data: { role: 'ADMIN' },
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      { path: 'dashboard', component: AdminDashboardComponent },
      { path: 'lessons', component: AdminLessonsComponent },
      { path: 'tags', component: AdminTagsComponent },
      { path: 'questions', component: AdminQuestionsComponent },
    ]
  },
  {
    path: '**',
    redirectTo: 'home'
  }
];
