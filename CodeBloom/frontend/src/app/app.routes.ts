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
    path: '**',
    redirectTo: 'home'
  }
];
