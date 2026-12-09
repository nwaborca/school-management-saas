import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error('Missing Supabase environment variables');
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function GET(req: NextRequest) {
  try {
    const supabase = getAdminSupabase();
    const { searchParams } = req.nextUrl;
    const action = searchParams.get('action') || 'exams';
    const schoolId = searchParams.get('schoolId');
    const examId = searchParams.get('examId');
    const studentId = searchParams.get('studentId');
    const classLevel = searchParams.get('classLevel');
    const status = searchParams.get('status');

    if (!schoolId) {
      return NextResponse.json({ error: 'schoolId is required' }, { status: 400 });
    }

    if (action === 'exams') {
      let query = supabase
        .from('cbt_exams')
        .select('*')
        .eq('school_id', schoolId)
        .order('created_at', { ascending: false });

      if (status) query = query.eq('status', status);

      const { data: rawExams, error } = await query;
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });

      let exams = rawExams || [];
      if (classLevel) {
        const baseClass = classLevel.replace(/\s+(?:Arm\s+[A-Z0-9]+|[A-Z])$/i, '').trim();
        exams = exams.filter((e: any) => {
          const examClass = String(e.class_level || '').trim();
          return (
            examClass === classLevel ||
            (baseClass && examClass === baseClass) ||
            examClass === 'ALL' ||
            examClass === 'All Classes'
          );
        });
      }

      if (status === 'published') {
        exams = exams.filter(
          (e: any) => !(e.assessment_slot === 'none' && typeof e.title === 'string' && e.title.trim().endsWith('Practice'))
        );
      }

      // Also fetch question counts per exam
      const examIds = (exams || []).map((e: any) => e.id);
      let questionCounts: Record<string, number> = {};
      if (examIds.length > 0) {
        const { data: qRows } = await supabase
          .from('cbt_questions')
          .select('exam_id')
          .in('exam_id', examIds);
        (qRows || []).forEach((q: any) => {
          questionCounts[q.exam_id] = (questionCounts[q.exam_id] || 0) + 1;
        });
      }

      return NextResponse.json({
        exams: (exams || []).map((e: any) => ({
          ...e,
          question_count: questionCounts[e.id] || 0,
        })),
      });
    }

    if (action === 'questions') {
      if (!examId) return NextResponse.json({ error: 'examId is required' }, { status: 400 });
      const { data, error } = await supabase
        .from('cbt_questions')
        .select('*')
        .eq('exam_id', examId)
        .eq('school_id', schoolId)
        .order('sort_order', { ascending: true });

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ questions: data || [] });
    }

    if (action === 'attempts') {
      let query = supabase
        .from('cbt_attempts')
        .select('*, students(id, full_name, reg_number, class_grade)')
        .eq('school_id', schoolId)
        .order('submitted_at', { ascending: false, nullsFirst: false });

      if (examId) query = query.eq('exam_id', examId);
      if (studentId) query = query.eq('student_id', studentId);

      const { data, error } = await query;
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ attempts: data || [] });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Internal server error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const supabase = getAdminSupabase();
    const body = await req.json();
    const { action, schoolId } = body;

    if (!schoolId) {
      return NextResponse.json({ error: 'schoolId is required' }, { status: 400 });
    }

    if (action === 'create_exam') {
      const { exam } = body;
      const { data, error } = await supabase
        .from('cbt_exams')
        .insert({
          school_id: schoolId,
          created_by: exam.created_by || null,
          title: exam.title,
          exam_mode: exam.exam_mode || 'single_subject',
          exam_standard: exam.exam_standard || 'SCHOOL',
          class_level: exam.class_level,
          subject: exam.subject,
          subjects_config: exam.subjects_config || [],
          term: exam.term || '1st Term',
          assessment_slot: exam.assessment_slot || 'none',
          duration_minutes: Number(exam.duration_minutes) || 45,
          total_marks: Number(exam.total_marks) || 100,
          shuffle_questions: exam.shuffle_questions ?? true,
          show_review_after_submit: exam.show_review_after_submit ?? true,
          status: exam.status || 'draft',
        })
        .select()
        .single();

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ exam: data });
    }

    if (action === 'update_exam') {
      const { examId, updates } = body;
      const { data, error } = await supabase
        .from('cbt_exams')
        .update(updates)
        .eq('id', examId)
        .eq('school_id', schoolId)
        .select()
        .single();

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ exam: data });
    }

    if (action === 'delete_exam') {
      const { examId } = body;
      const { error } = await supabase
        .from('cbt_exams')
        .delete()
        .eq('id', examId)
        .eq('school_id', schoolId);

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ success: true });
    }

    if (action === 'bulk_add_questions') {
      const { examId, questions } = body;
      if (!examId || !Array.isArray(questions) || questions.length === 0) {
        return NextResponse.json({ error: 'examId and questions array are required' }, { status: 400 });
      }
      const rows = questions.map((q: any, idx: number) => ({
        exam_id: examId,
        school_id: schoolId,
        subject: q.subject || 'General',
        question_text: q.question_text,
        option_a: q.option_a,
        option_b: q.option_b,
        option_c: q.option_c,
        option_d: q.option_d,
        correct_option: q.correct_option,
        explanation: q.explanation || null,
        marks: Number(q.marks) || 1,
        sort_order: q.sort_order ?? idx,
      }));
      const { data, error } = await supabase.from('cbt_questions').insert(rows).select();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ questions: data });
    }

    if (action === 'update_question') {
      const { questionId, updates } = body;
      const { data, error } = await supabase
        .from('cbt_questions')
        .update(updates)
        .eq('id', questionId)
        .eq('school_id', schoolId)
        .select()
        .single();

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ question: data });
    }

    if (action === 'delete_question') {
      const { questionId } = body;
      const { error } = await supabase
        .from('cbt_questions')
        .delete()
        .eq('id', questionId)
        .eq('school_id', schoolId);

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ success: true });
    }

    if (action === 'start_attempt') {
      const { examId, studentId, totalMarks } = body;
      const { data: existing } = await supabase
        .from('cbt_attempts')
        .select('*')
        .eq('exam_id', examId)
        .eq('student_id', studentId)
        .maybeSingle();

      if (existing) {
        return NextResponse.json({ attempt: existing });
      }

      const { data, error } = await supabase
        .from('cbt_attempts')
        .insert({
          exam_id: examId,
          school_id: schoolId,
          student_id: studentId,
          answers: {},
          subject_scores: {},
          score: 0,
          total_marks: Number(totalMarks) || 100,
          tab_switches: 0,
          status: 'in_progress',
        })
        .select()
        .single();

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ attempt: data });
    }

    if (action === 'save_attempt') {
      const { attemptId, answers, tabSwitches } = body;
      const { data, error } = await supabase
        .from('cbt_attempts')
        .update({
          answers: answers || {},
          tab_switches: Number(tabSwitches) || 0,
        })
        .eq('id', attemptId)
        .eq('school_id', schoolId)
        .select()
        .single();

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ attempt: data });
    }

    if (action === 'submit_attempt') {
      const { attemptId, examId, answers, tabSwitches, timedOut } = body;

      const { data: questions, error: qErr } = await supabase
        .from('cbt_questions')
        .select('*')
        .eq('exam_id', examId)
        .eq('school_id', schoolId);

      if (qErr) return NextResponse.json({ error: qErr.message }, { status: 500 });

      const { data: exam } = await supabase
        .from('cbt_exams')
        .select('total_marks, assessment_slot, subject, term, subjects_config')
        .eq('id', examId)
        .maybeSingle();

      let rawScore = 0;
      let rawTotal = 0;
      const subjectScores: Record<string, { score: number; total: number }> = {};

      (questions || []).forEach((q: any) => {
        const qMarks = Number(q.marks) || 1;
        rawTotal += qMarks;
        const subj = q.subject || 'General';
        if (!subjectScores[subj]) subjectScores[subj] = { score: 0, total: 0 };
        subjectScores[subj].total += qMarks;

        const chosen = answers?.[q.id];
        if (chosen && chosen === q.correct_option) {
          rawScore += qMarks;
          subjectScores[subj].score += qMarks;
        }
      });

      const targetTotal = Number(exam?.total_marks) || rawTotal || 100;
      const scaledScore = rawTotal > 0 ? Math.round((rawScore / rawTotal) * targetTotal * 10) / 10 : 0;

      const { data, error } = await supabase
        .from('cbt_attempts')
        .update({
          answers: answers || {},
          subject_scores: subjectScores,
          score: scaledScore,
          total_marks: targetTotal,
          tab_switches: Number(tabSwitches) || 0,
          status: timedOut ? 'timed_out' : 'submitted',
          submitted_at: new Date().toISOString(),
        })
        .eq('id', attemptId)
        .eq('school_id', schoolId)
        .select()
        .single();

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });

      // Optional Auto-Sync to Report Card (grades table) on submit
      const autoSync = Array.isArray(exam?.subjects_config) && exam.subjects_config[0]?.auto_sync_gradebook === true;
      const slot = exam?.assessment_slot;
      if (autoSync && slot && ['ca1', 'ca2', 'exam'].includes(slot) && data?.student_id) {
        const slotMax = slot === 'exam' ? 60 : 20;
        const ratio = targetTotal > 0 ? scaledScore / targetTotal : 0;
        const slotScore = Math.round(ratio * slotMax);

        const { data: existingGrade } = await supabase
          .from('grades')
          .select('*')
          .eq('school_id', schoolId)
          .eq('student_id', data.student_id)
          .eq('subject', exam.subject)
          .eq('term', exam.term)
          .maybeSingle();

        if (existingGrade) {
          await supabase.from('grades').update({ [slot]: slotScore }).eq('id', existingGrade.id);
        } else {
          await supabase.from('grades').insert({
            school_id: schoolId,
            student_id: data.student_id,
            subject: exam.subject,
            term: exam.term,
            ca1: slot === 'ca1' ? slotScore : 0,
            ca2: slot === 'ca2' ? slotScore : 0,
            exam: slot === 'exam' ? slotScore : 0,
          });
        }
      }

      return NextResponse.json({ attempt: data });
    }

    if (action === 'sync_gradebook') {
      const { examId } = body;
      const { data: exam, error: eErr } = await supabase
        .from('cbt_exams')
        .select('*')
        .eq('id', examId)
        .eq('school_id', schoolId)
        .single();

      if (eErr || !exam) return NextResponse.json({ error: eErr?.message || 'Exam not found' }, { status: 404 });
      if (!exam.assessment_slot || exam.assessment_slot === 'none') {
        return NextResponse.json({ error: 'Exam has no gradebook assessment_slot configured' }, { status: 400 });
      }

      const { data: attempts, error: aErr } = await supabase
        .from('cbt_attempts')
        .select('*')
        .eq('exam_id', examId)
        .eq('school_id', schoolId)
        .in('status', ['submitted', 'timed_out']);

      if (aErr) return NextResponse.json({ error: aErr.message }, { status: 500 });

      const slotMax = exam.assessment_slot === 'exam' ? 60 : 20;
      let syncedCount = 0;

      for (const att of attempts || []) {
        const ratio = Number(att.total_marks) > 0 ? Number(att.score) / Number(att.total_marks) : 0;
        const slotScore = Math.round(ratio * slotMax);

        const { data: existingGrade } = await supabase
          .from('grades')
          .select('*')
          .eq('school_id', schoolId)
          .eq('student_id', att.student_id)
          .eq('subject', exam.subject)
          .eq('term', exam.term)
          .maybeSingle();

        if (existingGrade) {
          await supabase
            .from('grades')
            .update({ [exam.assessment_slot]: slotScore })
            .eq('id', existingGrade.id);
        } else {
          await supabase.from('grades').insert({
            school_id: schoolId,
            student_id: att.student_id,
            subject: exam.subject,
            term: exam.term,
            ca1: exam.assessment_slot === 'ca1' ? slotScore : 0,
            ca2: exam.assessment_slot === 'ca2' ? slotScore : 0,
            exam: exam.assessment_slot === 'exam' ? slotScore : 0,
          });
        }
        syncedCount++;
      }

      return NextResponse.json({ success: true, syncedCount });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Internal server error' }, { status: 500 });
  }
}
